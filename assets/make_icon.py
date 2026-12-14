from pathlib import Path

from PIL import Image, ImageDraw


size = 1024
image = Image.new("RGBA", (size, size))
draw = ImageDraw.Draw(image)
for y in range(size):
    t = y / size
    draw.line((0, y, size, y), (10, int(144 - 76*t), int(111 - 45*t)))
mask = Image.new("L", image.size)
ImageDraw.Draw(mask).rounded_rectangle((24, 24, 999, 999), 280, fill=255)
image.putalpha(mask)
draw.rounded_rectangle((30, 30, 993, 993), 274, outline="#32997a", width=12)
draw.ellipse((325, 782, 699, 850), fill="#083f37")
draw.polygon([(292, 575), (512, 816), (732, 575)], fill="#f6fff9")
draw.ellipse((232, 122, 792, 682), fill="#f6fff9")
draw.ellipse((368, 258, 656, 546), fill="#086451")
draw.ellipse((438, 328, 586, 476), fill="#8aefbf")
image.save(Path(__file__).with_name("app.ico"),
           sizes=[(s, s) for s in (16, 20, 24, 32, 40, 48, 64, 96, 128, 256)])
