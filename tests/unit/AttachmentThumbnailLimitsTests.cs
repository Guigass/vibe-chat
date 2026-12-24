using System.Text;
using FluentAssertions;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats;
using SixLabors.ImageSharp.Formats.Gif;
using SixLabors.ImageSharp.Formats.Png;
using SixLabors.ImageSharp.Formats.Webp;
using SixLabors.ImageSharp.PixelFormats;
using VibeChat.Infrastructure;

namespace VibeChat.UnitTests;

/// <summary>What the worker may spend on an upload before refusing it (SEC-THUMBNAIL-MEMORY).</summary>
public sealed class AttachmentThumbnailLimitsTests
{
    // Both files stop at the header. A decoder that ran would complain about the missing pixels instead.
    [Theory]
    [InlineData("image/png")]
    [InlineData("image/gif")]
    public void Oversized_image_is_refused_without_being_decoded(string contentType)
    {
        const int pngSignatureAndHeader = 33;
        var headerOnly = contentType == "image/png"
            ? Encode(new Image<Rgba32>(8193, 1), new PngEncoder())[..pngSignatureAndHeader]
            : Gif(8193, 1, frames: 0);

        var result = AttachmentThumbnailCodec.FromContent(new MemoryStream(headerOnly), contentType);

        result.Error.Should().Be("InputTooLarge");
        (result.Width, result.Height).Should().Be((8193, 1));
    }

    [Fact]
    public void Gif_frames_do_not_multiply_memory()
    {
        // Under 1 MiB per frame ImageSharp uses managed arrays, which is what this counter sees.
        const int edge = 500;
        const int frames = 60;
        const long everyFrameDecoded = frames * edge * edge * 4L;
        var gif = new MemoryStream(Gif(edge, edge, frames));

        var before = GC.GetAllocatedBytesForCurrentThread();
        var result = AttachmentThumbnailCodec.FromContent(gif, "image/gif");
        var allocated = GC.GetAllocatedBytesForCurrentThread() - before;

        result.Error.Should().BeNull();
        (result.Width, result.Height).Should().Be((edge, edge));
        allocated.Should().BeLessThan(everyFrameDecoded / 2);
    }

    [Theory]
    [InlineData("image/gif")]
    [InlineData("image/webp")]
    [InlineData("image/png")]
    public void Thumbnail_of_an_animation_is_its_first_frame(string contentType)
    {
        var animation = new Image<Rgba32>(32, 16, Color.Red);
        animation.Frames.CreateFrame(Color.Blue);
        animation.Frames.CreateFrame(Color.Blue);
        IImageEncoder encoder = contentType switch
        {
            "image/gif" => new GifEncoder(),
            "image/webp" => new WebpEncoder(),
            _ => new PngEncoder()
        };

        var result = AttachmentThumbnailCodec.FromContent(new MemoryStream(Encode(animation, encoder)), contentType);

        result.Error.Should().BeNull();
        using var thumbnail = Image.Load<Rgba32>(result.WebpBytes);
        thumbnail.Frames.Count.Should().Be(1);
        thumbnail[16, 8].R.Should().BeGreaterThan(200);
        thumbnail[16, 8].B.Should().BeLessThan(50);
    }

    [Fact]
    public void Webp_frame_larger_than_its_canvas_is_refused()
    {
        var animation = new Image<Rgba32>(16, 16);
        animation.Frames.CreateFrame(Color.Blue);
        var webp = Encode(animation, new WebpEncoder());

        // The header keeps saying 16x16; only the first frame claims 5120x5120, just over the pixel limit.
        // Sizes are stored minus one, in 24 bits.
        const int chunkHeaderAndOffsets = 14;
        var frameSize = webp.AsSpan().IndexOf("ANMF"u8) + chunkHeaderAndOffsets;
        new byte[] { 0xFF, 0x13, 0, 0xFF, 0x13, 0 }.CopyTo(webp, frameSize);

        var result = AttachmentThumbnailCodec.FromContent(new MemoryStream(webp), "image/webp");

        result.Error.Should().Be("InputTooLarge");
    }

    [Fact]
    public void Oversized_pdf_page_is_refused_without_being_rendered()
    {
        // 200 inches is 60000 px at 300 DPI: no bitmap that size can be allocated, so rendering first
        // would report the renderer's error instead.
        var result = AttachmentThumbnailCodec.FromContent(new MemoryStream(Pdf(14_400, 14_400)), "application/pdf");

        result.Error.Should().Be("InputTooLarge");
        result.PageCount.Should().Be(1);
        result.Width.Should().BeGreaterThan(50_000);
    }

    [Fact]
    public void Ordinary_pdf_page_still_gets_a_thumbnail()
    {
        var result = AttachmentThumbnailCodec.FromContent(new MemoryStream(Pdf(612, 792)), "application/pdf");

        result.Error.Should().BeNull();
        result.PageCount.Should().Be(1);
        using var thumbnail = Image.Load(result.WebpBytes);
        (thumbnail.Width, thumbnail.Height).Should().Be((495, 640));
    }

    private static byte[] Encode(Image image, IImageEncoder encoder)
    {
        using (image)
        {
            using var output = new MemoryStream();
            image.Save(output, encoder);
            return output.ToArray();
        }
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
