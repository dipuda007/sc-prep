"""Generates icon.ico (and PNG sizes for Android) - a terminal prompt on blue."""
from PIL import Image, ImageDraw

def draw_icon(size):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = size // 6
    # rounded dark-blue terminal body
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=(16, 24, 43, 255),
                        outline=(94, 141, 250, 255), width=max(2, size // 32))
    # title bar
    d.rounded_rectangle([0, 0, size - 1, size // 4], radius=r, fill=(30, 58, 138, 255))
    d.rectangle([0, size // 8, size - 1, size // 4], fill=(30, 58, 138, 255))
    # ">" prompt
    w = max(3, size // 12)
    x0, y0 = size // 5, int(size * 0.42)
    x1, y1 = int(size * 0.42), int(size * 0.58)
    d.line([(x0, y0), (x1, (y0 + y1) // 2), (x0, y1 + (y1 - y0))], fill=(110, 231, 160, 255),
           width=w, joint="curve")
    # "_" cursor
    d.rectangle([int(size * 0.52), int(size * 0.68), int(size * 0.8), int(size * 0.68) + w],
                fill=(110, 231, 160, 255))
    return img

if __name__ == "__main__":
    sizes = [16, 24, 32, 48, 64, 128, 256]
    imgs = [draw_icon(s) for s in sizes]
    imgs[-1].save("icon.ico", sizes=[(s, s) for s in sizes])
    # PNGs for Android mipmaps
    for s, name in [(48, "mdpi"), (72, "hdpi"), (96, "xhdpi"), (144, "xxhdpi"), (192, "xxxhdpi")]:
        draw_icon(s).save("ic_launcher_%s.png" % name)
    draw_icon(256).save("icon.png")
    print("icon.ico + PNGs written")
