using System.Buffers.Binary;
using System.Text;
using Microsoft.Extensions.Logging;
using SkiaSharp;
using VibeChat.Files;

namespace VibeChat.Infrastructure;

/// <summary>Decoded thumbnail bytes ready for storage (B-090).</summary>
public sealed record AttachmentThumbnailCodecResult(
    bool Success,
    byte[]? WebpBytes,
    int Width,
    int Height,
    int? PageCount,
    string? Error);

/// <summary>CPU-bound thumbnail codec — SkiaSharp for images, PDFtoImage for PDF page 1.</summary>
public static class AttachmentThumbnailCodec
{
    private const int WebpQuality = 80;
    private const int PdfDpi = 300; // only for the size we record; the page is drawn at the thumbnail size
    private const int PdfMaxPagePoints = 14_400; // the longest side the PDF format allows

    public static AttachmentThumbnailCodecResult FromImage(Stream input)
    {
        try
        {
            var bytes = ReadToEnd(input);
            using var codec = OpenImage(bytes);
            if (codec is null)
            {
                return new AttachmentThumbnailCodecResult(false, null, 0, 0, null, "UnsupportedImage");
            }

            // The codec has only read the header: no pixel is in memory yet.
            var info = codec.Info;
            var size = UprightSize(info.Size, codec.EncodedOrigin);
            if (!AttachmentPolicies.IsWithinThumbnailInputLimits(size.Width, size.Height))
            {
                return new AttachmentThumbnailCodecResult(
                    false, null, size.Width, size.Height, null, "InputTooLarge");
            }

            // GetPixels fills this one bitmap with the first frame and never looks at the others: the
            // thumbnail is a still and the web animates the original (B-090).
            using var bitmap = new SKBitmap(info
                .WithColorType(SKColorType.Rgba8888)
                .WithAlphaType(info.IsOpaque ? SKAlphaType.Opaque : SKAlphaType.Premul));
            var decoded = codec.GetPixels(bitmap.Info, bitmap.GetPixels());

            // The last two mean a damaged file whose readable part is in the bitmap, which is also what
            // a browser shows.
            if (decoded is not (SKCodecResult.Success or SKCodecResult.IncompleteInput or SKCodecResult.ErrorInInput))
            {
                return new AttachmentThumbnailCodecResult(
                    false, null, size.Width, size.Height, null, decoded.ToString());
            }

            using var thumbnail = Reduce(bitmap, codec.EncodedOrigin, ThumbnailSize(size));
            var webp = EncodeWebp(thumbnail, IsLossless(codec.EncodedFormat, bytes));
            return new AttachmentThumbnailCodecResult(true, webp, size.Width, size.Height, null, null);
        }
        catch (Exception ex)
        {
            return new AttachmentThumbnailCodecResult(false, null, 0, 0, null, Truncate(ex.Message));
        }
    }

    public static AttachmentThumbnailCodecResult FromPdf(Stream input)
    {
        try
        {
            var pdfBytes = ReadToEnd(input);
            if (pdfBytes.Length == 0)
            {
                return new AttachmentThumbnailCodecResult(false, null, 0, 0, null, "EmptyPdf");
            }

#pragma warning disable CA1416 // PDFtoImage supports linux/windows/macos — our Docker runtime targets
            var pageSizes = PDFtoImage.Conversion.GetPageSizes(pdfBytes);
            var pageCount = pageSizes.Count;
            if (pageCount == 0)
            {
                return new AttachmentThumbnailCodecResult(false, null, 0, 0, 0, "EmptyPdf");
            }

            var page = pageSizes[0];
            var size = new SKSizeI((int)(page.Width * (PdfDpi / 72f)), (int)(page.Height * (PdfDpi / 72f)));
            if (Math.Max(page.Width, page.Height) > PdfMaxPagePoints)
            {
                return new AttachmentThumbnailCodecResult(
                    false, null, size.Width, size.Height, pageCount, "InputTooLarge");
            }

            // ToImage allocates the whole bitmap before drawing, and a page can declare any size. Asking for
            // the thumbnail keeps that bitmap small and the text sharper than reducing a larger one.
            var target = ThumbnailSize(size);
            using var thumbnail = PDFtoImage.Conversion.ToImage(
                pdfBytes, page: 0, options: new(Width: target.Width, Height: target.Height));
#pragma warning restore CA1416

            var webp = EncodeWebp(thumbnail, lossless: true);
            return new AttachmentThumbnailCodecResult(true, webp, size.Width, size.Height, pageCount, null);
        }
        catch (Exception ex)
        {
            return new AttachmentThumbnailCodecResult(false, null, 0, 0, null, Truncate(ex.Message));
        }
    }

    public static AttachmentThumbnailCodecResult FromContent(Stream input, string contentType)
    {
        if (AttachmentPolicies.IsPdfContentType(contentType))
        {
            return FromPdf(input);
        }

        if ((contentType ?? string.Empty).Trim().StartsWith("image/", StringComparison.OrdinalIgnoreCase))
        {
            return FromImage(input);
        }

        return new AttachmentThumbnailCodecResult(false, null, 0, 0, null, "UnsupportedContentType");
    }

    /// <returns>Null when the bytes are not one of the image formats we accept.</returns>
    private static SKCodec? OpenImage(Span<byte> bytes)
    {
        // Skia picks the decoder from these same first bytes, not from the declared content type, and hands
        // whatever it does not recognize to its camera RAW parser as soon as the codec is created. Nothing
        // else checks the bytes while Files:MalwareScan is off.
        if (bytes.StartsWith<byte>([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))
        {
            bytes = KeepPixelChunks(bytes);
        }
        else if (!bytes.StartsWith<byte>([0xFF, 0xD8, 0xFF])
            && !bytes.StartsWith("GIF8"u8)
            && !(bytes.Length >= 14 && bytes.StartsWith("RIFF"u8) && bytes[8..].StartsWith("WEBPVP"u8)))
        {
            return null;
        }

        using var data = SKData.CreateCopy(bytes);
        return SKCodec.Create(data);
    }

    /// <summary>Drops, in place, every PNG chunk that does not change how the pixels look.</summary>
    /// <remarks>
    /// The decoder unpacks each compressed text chunk it meets, up to 8 MB apiece and a thousand per file, so
    /// a 7 MB upload could take gigabytes. The thumbnail shows none of that text.
    /// </remarks>
    private static Span<byte> KeepPixelChunks(Span<byte> png)
    {
        const int signature = 8;
        const int lengthTypeAndCrc = 12;
        var kept = signature;
        for (var rest = png[signature..]; rest.Length >= lengthTypeAndCrc;)
        {
            var declared = lengthTypeAndCrc + (long)BinaryPrimitives.ReadUInt32BigEndian(rest);
            var chunk = rest[..(int)Math.Min(declared, rest.Length)];
            if (Encoding.ASCII.GetString(chunk[4..8]) is
                "IHDR" or "PLTE" or "tRNS" or "IDAT" or "IEND" or "iCCP" or "sRGB" or "gAMA" or "cHRM")
            {
                chunk.CopyTo(png[kept..]);
                kept += chunk.Length;
            }

            rest = rest[chunk.Length..];
        }

        return png[..kept];
    }

    /// <summary>Screenshots and drawings arrive without loss, and lossy compression smears their small text.</summary>
    private static bool IsLossless(SKEncodedImageFormat format, ReadOnlySpan<byte> bytes) => format switch
    {
        SKEncodedImageFormat.Png or SKEncodedImageFormat.Gif => true,
        SKEncodedImageFormat.Webp => bytes.IndexOf("VP8L"u8) >= 0, // the chunk that holds lossless pixels
        _ => false
    };

    private static SKSizeI ThumbnailSize(SKSizeI original)
    {
        var scale = Math.Min(
            1, AttachmentPolicies.ThumbnailMaxEdgePx / (double)Math.Max(original.Width, original.Height));
        return new SKSizeI(
            Math.Max(1, (int)Math.Round(original.Width * scale)),
            Math.Max(1, (int)Math.Round(original.Height * scale)));
    }

    /// <summary>Draws the source upright, filling a bitmap of the given size.</summary>
    private static SKBitmap Reduce(SKBitmap source, SKEncodedOrigin origin, SKSizeI target)
    {
        // A tagged color space costs 480 bytes per thumbnail and says nothing when it is sRGB. A wide-gamut
        // photo keeps its own.
        var colorSpace = source.ColorSpace is { IsSrgb: false } wide ? wide : null;
        var reduced = new SKBitmap(
            new SKImageInfo(target.Width, target.Height, SKColorType.Rgba8888, source.AlphaType, colorSpace));
        var upright = UprightSize(source.Info.Size, origin);
        using var canvas = new SKCanvas(reduced);
        using var pixels = source.PeekPixels();
        using var image = SKImage.FromPixels(pixels);
        canvas.Scale(target.Width / (float)upright.Width, target.Height / (float)upright.Height);
        canvas.Concat(ToUpright(origin, upright.Width, upright.Height));
        // Without mipmaps a large reduction skips source pixels, and small text breaks up.
        canvas.DrawImage(image, 0, 0, new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
        return reduced;
    }

    private static byte[] EncodeWebp(SKBitmap thumbnail, bool lossless)
    {
        using var pixels = thumbnail.PeekPixels();
        using var webp = pixels.Encode(new SKWebpEncoderOptions(
            lossless ? SKWebpEncoderCompression.Lossless : SKWebpEncoderCompression.Lossy, WebpQuality));
        return webp?.ToArray() ?? throw new InvalidOperationException("WebpEncodingFailed");
    }

    // Phones store the photo as the sensor saw it plus an EXIF orientation. The WebP carries no EXIF, so the
    // rotation has to be in its pixels.
    private static SKSizeI UprightSize(SKSizeI size, SKEncodedOrigin origin) =>
        origin >= SKEncodedOrigin.LeftTop ? new SKSizeI(size.Height, size.Width) : size;

    /// <summary>Skia's own SkEncodedOriginToMatrix, which SkiaSharp does not expose.</summary>
    private static SKMatrix ToUpright(SKEncodedOrigin origin, int width, int height) => origin switch
    {
        SKEncodedOrigin.TopRight => new SKMatrix(-1, 0, width, 0, 1, 0, 0, 0, 1),
        SKEncodedOrigin.BottomRight => new SKMatrix(-1, 0, width, 0, -1, height, 0, 0, 1),
        SKEncodedOrigin.BottomLeft => new SKMatrix(1, 0, 0, 0, -1, height, 0, 0, 1),
        SKEncodedOrigin.LeftTop => new SKMatrix(0, 1, 0, 1, 0, 0, 0, 0, 1),
        SKEncodedOrigin.RightTop => new SKMatrix(0, -1, width, 1, 0, 0, 0, 0, 1),
        SKEncodedOrigin.RightBottom => new SKMatrix(0, -1, width, -1, 0, height, 0, 0, 1),
        SKEncodedOrigin.LeftBottom => new SKMatrix(0, 1, 0, -1, 0, height, 0, 0, 1),
        _ => SKMatrix.Identity
    };

    private static byte[] ReadToEnd(Stream input)
    {
        using var copy = new MemoryStream();
        input.CopyTo(copy);
        return copy.ToArray();
    }

    private static string Truncate(string message) =>
        message.Length <= 200 ? message : message[..200];
}

/// <summary>Loads original from object storage, generates WebP thumb, writes derivative (B-090).</summary>
public sealed class AttachmentThumbnailGenerator(
    IObjectStorage storage,
    ILogger<AttachmentThumbnailGenerator> logger)
{
    public async Task<bool> TryGenerateAsync(Attachment attachment, CancellationToken cancellationToken)
    {
        if (!AttachmentPolicies.IsThumbnailEligible(attachment.ContentType))
        {
            attachment.ThumbnailStatus = null;
            return false;
        }

        attachment.ThumbnailStatus = ThumbnailStatus.Pending;

        await using var original = await storage.GetObjectAsync(attachment.StorageKey, cancellationToken);
        if (original is null)
        {
            attachment.ThumbnailStatus = ThumbnailStatus.Failed;
            logger.LogWarning("Thumbnail source missing for attachment {AttachmentId}", attachment.Id);
            return false;
        }

        var codec = AttachmentThumbnailCodec.FromContent(original, attachment.ContentType);
        attachment.Width = codec.Width > 0 ? codec.Width : attachment.Width;
        attachment.Height = codec.Height > 0 ? codec.Height : attachment.Height;
        if (codec.PageCount is int pages)
        {
            attachment.PageCount = pages;
        }

        if (!codec.Success || codec.WebpBytes is null || codec.WebpBytes.Length == 0)
        {
            attachment.ThumbnailStatus = ThumbnailStatus.Failed;
            logger.LogWarning(
                "Thumbnail generation failed for attachment {AttachmentId}: {Error}",
                attachment.Id,
                codec.Error ?? "Unknown");
            return false;
        }

        var thumbKey = AttachmentPolicies.BuildThumbnailKey(
            attachment.TenantId,
            attachment.ChannelId,
            attachment.Id);
        await using var upload = new MemoryStream(codec.WebpBytes, writable: false);
        await storage.PutObjectAsync(
            thumbKey,
            upload,
            AttachmentPolicies.ThumbnailContentType,
            cancellationToken);

        attachment.ThumbnailKey = thumbKey;
        attachment.ThumbnailStatus = ThumbnailStatus.Ready;
        return true;
    }
}
