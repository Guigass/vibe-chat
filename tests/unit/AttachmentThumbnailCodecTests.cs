using System.Buffers.Binary;
using System.Diagnostics;
using System.IO.Compression;
using System.Text;
using FluentAssertions;
using SkiaSharp;
using VibeChat.Infrastructure;

namespace VibeChat.UnitTests;

public sealed class AttachmentThumbnailCodecTests
{
    // 32x16, a red frame and then a blue one.
    private const string AnimatedGif =
        "R0lGODlhIAAQAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAIAAQAAAIJwABCBxIsKDBgwgT" +
        "KlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjxADAgAh+QQBCgABACwAAAAAIAAQAIEAAP8AAAAAAAAAAAAIJwABCBxIsKDBgwgTKlzI" +
        "sKHDhxAjSpxIsaLFixgzatzIsaPHjxADAgA7";

    private const string AnimatedWebp =
        "UklGRoQAAABXRUJQVlA4WAoAAAACAAAAHwAADwAAQU5JTQYAAAAAAAAAAABBTk1GKAAAAAAAAAAAAB8AAA8AAGQAAAJWUDhMDwAA" +
        "AC8fwAMABxD9j/4HIqL/AQBBTk1GKAAAAAAAAAAAAB8AAA8AAGQAAABWUDhMDwAAAC8fwAMABxDR//4HIqL/AQA=";

    private const string AnimatedPng =
        "iVBORw0KGgoAAAANSUhEUgAAACAAAAAQCAIAAAD4YuoOAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAAgAAAAEAAA" +
        "AAAAAAAAAGQD6AAAv4HRJgAAAB5JREFUeJxj/M9AW8BEY/NHLRi1YNSCUQtGLaAKAABwWwEf4sNgtAAAABpmY1RMAAAAAQAAACAA" +
        "AAAQAAAAAAAAAAAAZAPoAAAk8jvyAAAAJGZkQVQAAAACeJxjZGD4z0BLwERT00ctGLVg1IJRC0YtoBIAAG5dAR9Dk2MyAAAAAElF" +
        "TkSuQmCC";

    [Theory]
    [InlineData("png")]
    [InlineData("jpeg")]
    [InlineData("webp")]
    [InlineData("gif")]
    public void Every_accepted_image_format_is_decoded_whatever_type_was_declared(string format)
    {
        using var picture = new SKBitmap(32, 16);
        var image = format switch
        {
            "png" => Encode(picture, SKEncodedImageFormat.Png),
            "jpeg" => Encode(picture, SKEncodedImageFormat.Jpeg),
            "webp" => Encode(picture, SKEncodedImageFormat.Webp),
            _ => Convert.FromBase64String(AnimatedGif)
        };

        var result = Generate(image, "image/png");

        result.Error.Should().BeNull();
        (result.Width, result.Height).Should().Be((32, 16));
    }

    // Each sample is a valid 1x1 image. Skia opens the first three on its own.
    [Theory]
    [InlineData("bmp", "Qk06AAAAAAAAADYAAAAoAAAAAQAAAAEAAAABABgAAAAAAAQAAADEDgAAxA4AAAAAAAAAAAAAAAD/AA==")]
    [InlineData("wbmp", "AAABAYA=")]
    [InlineData(
        "dng",
        "SUkqAAgAAAANAP4ABAABAAAAAAAAAAABBAABAAAAAQAAAAEBBAABAAAAAQAAAAIBAwABAAAACAAAAAMBAwABAAAAAQAAAAYBAwAB" +
        "AAAATIgAABEBBAABAAAAqgAAABUBAwABAAAAAQAAABYBBAABAAAAAQAAABcBBAABAAAAAQAAABwBAwABAAAAAQAAABLGAQAEAAAA" +
        "AQQAABPGAQAEAAAAAQEAAAAAAAAA")]
    [InlineData(
        "tiff",
        "SUkqAAgAAAAKAAABBAABAAAAAQAAAAEBBAABAAAAAQAAAAIBAwADAAAAhgAAAAMBAwABAAAAAQAAAAYBAwABAAAAAgAAABEBBAAB" +
        "AAAAjAAAABUBAwABAAAAAwAAABYBBAABAAAAAQAAABcBBAABAAAAAwAAABwBAwABAAAAAQAAAAAAAAAIAAgACAD/AAA=")]
    [InlineData("tga", "AAACAAAAAAAAAAAAAQABABgAAAD/")]
    [InlineData("pbm", "UDEgMSAxIDEK")]
    [InlineData("qoi", "cW9pZgAAAAEAAAABAwD+/wAAAAAAAAAAAAE=")]
    public void Other_formats_declared_as_png_are_never_decoded(string format, string sample)
    {
        var result = Generate(Convert.FromBase64String(sample), "image/png");

        result.Error.Should().Be("UnsupportedImage", "{0} is not an accepted format", format);
    }

    [Fact]
    public void Oversized_image_is_refused_without_being_decoded()
    {
        const int edge = 20_000;
        const long decoded = edge * edge * 4L;

        var result = Generate(Png(edge, edge), "image/png", mostMemory: decoded / 2);

        result.Error.Should().Be("InputTooLarge");
        (result.Width, result.Height).Should().Be((edge, edge));
    }

    [Fact]
    public void Gif_frames_do_not_multiply_memory()
    {
        const int edge = 2_000;
        const int frames = 60;
        const long everyFrameDecoded = frames * edge * edge * 4L;

        var result = Generate(Gif(edge, edge, frames), "image/gif", mostMemory: everyFrameDecoded / 2);

        result.Error.Should().BeNull();
        (result.Width, result.Height).Should().Be((edge, edge));
    }

    [Fact]
    public void Compressed_text_in_a_png_is_not_unpacked()
    {
        const int chunks = 100;
        var comment = new byte[7_900_000]; // just under what the PNG decoder accepts
        Array.Fill(comment, (byte)'a');
        var text = Chunk("zTXt", [.. "Comment\0\0"u8, .. Compress(comment)]);
        var png = Png(32, 16, beforePixels: Enumerable.Repeat(text, chunks).SelectMany(bytes => bytes));

        var result = Generate(png, "image/png", mostMemory: chunks * comment.LongLength / 2);

        result.Error.Should().BeNull();
        (result.Width, result.Height).Should().Be((32, 16));
    }

    [Theory]
    [InlineData("image/gif", AnimatedGif)]
    [InlineData("image/webp", AnimatedWebp)]
    [InlineData("image/png", AnimatedPng)]
    public void Thumbnail_of_an_animation_is_its_first_frame(string contentType, string animation)
    {
        var result = Generate(Convert.FromBase64String(animation), contentType);

        result.Error.Should().BeNull();
        using var codec = SKCodec.Create(new MemoryStream(result.WebpBytes!));
        codec.FrameCount.Should().BeLessThan(2);
        using var thumbnail = SKBitmap.Decode(result.WebpBytes);
        thumbnail.GetPixel(16, 8).Should().Be(SKColors.Red);
    }

    [Fact]
    public void Webp_frame_larger_than_its_canvas_is_refused()
    {
        // The canvas, which is what the limits check, keeps saying 32x16. The first frame claims 5120x5120 in
        // its own header and again in its pixel data. Both store the sizes minus one, in 24 and in 14 bits.
        var webp = Convert.FromBase64String(AnimatedWebp);
        new byte[] { 0xFF, 0x13, 0, 0xFF, 0x13, 0 }.CopyTo(webp, webp.AsSpan().IndexOf("ANMF"u8) + 14);
        new byte[] { 0xFF, 0xD3, 0xFF, 0x04 }.CopyTo(webp, webp.AsSpan().IndexOf("VP8L"u8) + 9);

        var result = Generate(webp, "image/webp");

        result.Error.Should().Be("UnsupportedImage");
    }

    // Phones store what the sensor saw and write 6 or 8 for a photo taken upright.
    [Theory]
    [InlineData(1, "RGBW")]
    [InlineData(2, "GRWB")]
    [InlineData(3, "WBGR")]
    [InlineData(4, "BWRG")]
    [InlineData(5, "RBGW")]
    [InlineData(6, "BRWG")]
    [InlineData(7, "WGBR")]
    [InlineData(8, "GWRB")]
    public void Photo_is_turned_upright(byte exifOrientation, string expectedCorners)
    {
        using var stored = FourColors(1600, 800);
        var jpeg = Encode(stored, SKEncodedImageFormat.Jpeg);
        byte[] exif =
        [
            0xFF, 0xE1, 0, 34, .. "Exif\0\0"u8,
            .. "II*\0"u8, 8, 0, 0, 0, 1, 0,
            0x12, 1, 3, 0, 1, 0, 0, 0, exifOrientation, 0, 0, 0, 0, 0, 0, 0
        ];

        var result = Generate([.. jpeg[..2], .. exif, .. jpeg[2..]], "image/jpeg");

        var isTurned = exifOrientation >= 5;
        (result.Width, result.Height).Should().Be(isTurned ? (800, 1600) : (1600, 800));
        using var thumbnail = SKBitmap.Decode(result.WebpBytes);
        (thumbnail.Width, thumbnail.Height).Should().Be(isTurned ? (320, 640) : (640, 320));
        Corners(thumbnail).Should().Be(expectedCorners);
    }

    [Fact]
    public void Damaged_photo_shows_the_part_that_can_be_read()
    {
        using var stored = FourColors(1600, 800);
        var jpeg = Encode(stored, SKEncodedImageFormat.Jpeg);

        var result = Generate(jpeg[..(jpeg.Length / 2)], "image/jpeg");

        result.Error.Should().BeNull();
        using var thumbnail = SKBitmap.Decode(result.WebpBytes);
        Corners(thumbnail).Should().StartWith("RG");
    }

    [Theory]
    [InlineData("png", true)]
    [InlineData("gif", true)]
    [InlineData("lossless webp", true)]
    [InlineData("lossy webp", false)]
    [InlineData("jpeg", false)]
    public void Only_a_lossless_original_gets_a_lossless_thumbnail(string original, bool isLossless)
    {
        using var picture = FourColors(64, 32);
        using var pixels = picture.PeekPixels();
        var image = original switch
        {
            "png" => Encode(picture, SKEncodedImageFormat.Png),
            "jpeg" => Encode(picture, SKEncodedImageFormat.Jpeg),
            "gif" => Convert.FromBase64String(AnimatedGif),
            "lossy webp" => pixels.Encode(new SKWebpEncoderOptions(SKWebpEncoderCompression.Lossy, 90))!.ToArray(),
            _ => pixels.Encode(new SKWebpEncoderOptions(SKWebpEncoderCompression.Lossless, 90))!.ToArray()
        };

        var result = Generate(image, "image/png");

        result.Error.Should().BeNull();
        (result.WebpBytes.AsSpan().IndexOf("VP8L"u8) >= 0).Should().Be(isLossless);
    }

    [Fact]
    public void Transparent_image_stays_transparent()
    {
        using var picture = new SKBitmap(1200, 800);
        picture.Erase(SKColors.Transparent);

        var result = Generate(Encode(picture, SKEncodedImageFormat.Png), "image/png");

        using var thumbnail = SKBitmap.Decode(result.WebpBytes);
        thumbnail.GetPixel(320, 200).Alpha.Should().Be(0);
    }

    [Fact]
    public void Pdf_page_becomes_a_thumbnail()
    {
        var result = Generate(Pdf(612, 792), "application/pdf");

        result.Error.Should().BeNull();
        result.PageCount.Should().Be(1);
        (result.Width, result.Height).Should().Be((2550, 3299)); // Letter at 300 DPI
        using var thumbnail = SKBitmap.Decode(result.WebpBytes);
        (thumbnail.Width, thumbnail.Height).Should().Be((495, 640));
    }

    // At 300 DPI the first page would take 1 GB. The second is the longest side the format allows.
    [Theory]
    [InlineData(3_840)]
    [InlineData(14_400)]
    public void Large_pdf_page_only_costs_its_thumbnail(int points)
    {
        const long megabyte = 1024 * 1024;

        var result = Generate(Pdf(points, points), "application/pdf", mostMemory: 500 * megabyte);

        result.Error.Should().BeNull();
        using var thumbnail = SKBitmap.Decode(result.WebpBytes);
        (thumbnail.Width, thumbnail.Height).Should().Be((640, 640));
    }

    [Fact]
    public void Pdf_page_longer_than_the_format_allows_is_refused()
    {
        var result = Generate(Pdf(14_401, 10), "application/pdf");

        result.Error.Should().Be("InputTooLarge");
        result.PageCount.Should().Be(1);
    }

    private static AttachmentThumbnailCodecResult Generate(byte[] content, string contentType) =>
        AttachmentThumbnailCodec.FromContent(new MemoryStream(content), contentType);

    /// <summary>Decoded pixels live outside the GC heap, so only the peak of the whole process shows them.</summary>
    private static AttachmentThumbnailCodecResult Generate(byte[] content, string contentType, long mostMemory)
    {
        var before = PeakMemory();
        var result = Generate(content, contentType);
        (PeakMemory() - before).Should().BeLessThan(mostMemory);
        return result;

        static long PeakMemory()
        {
            using var process = Process.GetCurrentProcess();
            return process.PeakWorkingSet64;
        }
    }

    private static byte[] Encode(SKBitmap bitmap, SKEncodedImageFormat format)
    {
        using var encoded = bitmap.Encode(format, 95);
        return encoded.ToArray();
    }

    /// <summary>Red and green on top, blue and white below.</summary>
    private static SKBitmap FourColors(int width, int height)
    {
        var bitmap = new SKBitmap(width, height);
        bitmap.Erase(SKColors.Red, SKRectI.Create(0, 0, width / 2, height / 2));
        bitmap.Erase(SKColors.Lime, SKRectI.Create(width / 2, 0, width / 2, height / 2));
        bitmap.Erase(SKColors.Blue, SKRectI.Create(0, height / 2, width / 2, height / 2));
        bitmap.Erase(SKColors.White, SKRectI.Create(width / 2, height / 2, width / 2, height / 2));
        return bitmap;
    }

    private static string Corners(SKBitmap bitmap)
    {
        var (left, right) = (bitmap.Width / 4, bitmap.Width * 3 / 4);
        var (top, bottom) = (bitmap.Height / 4, bitmap.Height * 3 / 4);
        return $"{Name(left, top)}{Name(right, top)}{Name(left, bottom)}{Name(right, bottom)}";

        string Name(int x, int y)
        {
            var color = bitmap.GetPixel(x, y);
            return (color.Red > 128, color.Green > 128, color.Blue > 128) switch
            {
                (true, true, true) => "W",
                (true, false, false) => "R",
                (false, true, false) => "G",
                (false, false, true) => "B",
                _ => "?"
            };
        }
    }

    /// <summary>A two-color palette: one bit per pixel in the file, a full color once decoded.</summary>
    private static byte[] Png(int width, int height, IEnumerable<byte>? beforePixels = null)
    {
        var header = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(header, width);
        BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(4), height);
        header[8] = 1; // bits per pixel
        header[9] = 3; // palette
        var rows = new byte[height * (1 + (width + 7) / 8)];
        return
        [
            0x89, .. "PNG\r\n"u8, 0x1A, 0x0A,
            .. Chunk("IHDR", header),
            .. beforePixels ?? [],
            .. Chunk("PLTE", [0, 0, 0, 255, 255, 255]),
            .. Chunk("IDAT", Compress(rows)),
            .. Chunk("IEND", [])
        ];
    }

    private static byte[] Chunk(string type, byte[] data)
    {
        var chunk = new byte[12 + data.Length];
        BinaryPrimitives.WriteInt32BigEndian(chunk, data.Length);
        Encoding.ASCII.GetBytes(type, chunk.AsSpan(4));
        data.CopyTo(chunk, 8);

        var crc = uint.MaxValue;
        foreach (var value in chunk.AsSpan(4, 4 + data.Length))
        {
            crc ^= value;
            for (var bit = 0; bit < 8; bit++)
            {
                crc = (crc & 1) == 0 ? crc >> 1 : (crc >> 1) ^ 0xEDB88320;
            }
        }

        BinaryPrimitives.WriteUInt32BigEndian(chunk.AsSpan(8 + data.Length), ~crc);
        return chunk;
    }

    private static byte[] Compress(byte[] data)
    {
        using var output = new MemoryStream();
        using (var zlib = new ZLibStream(output, CompressionLevel.Optimal))
        {
            zlib.Write(data);
        }

        return output.ToArray();
    }

    /// <summary>Every frame draws one pixel, yet decodes to a full canvas.</summary>
    private static byte[] Gif(int width, int height, int frames)
    {
        byte[] screen = [(byte)width, (byte)(width >> 8), (byte)height, (byte)(height >> 8), 0x80, 0, 0];
        byte[] palette = [0, 0, 0, 255, 255, 255];
        byte[] frame = [0x2C, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0];
        return
        [
            .. "GIF89a"u8,
            .. screen,
            .. palette,
            .. Enumerable.Repeat(frame, frames).SelectMany(bytes => bytes),
            0x3B
        ];
    }

    private static byte[] Pdf(int widthInPoints, int heightInPoints) => Encoding.ASCII.GetBytes(
        $"""
        %PDF-1.4
        1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
        2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
        3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 {widthInPoints} {heightInPoints}]>>endobj
        trailer<</Root 1 0 R>>
        %%EOF
        """);
}
