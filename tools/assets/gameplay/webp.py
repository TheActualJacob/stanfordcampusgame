"""Screenshots to small WebP pictures, cropped to what they show: python3 webp.py <folder with png> <target folder> [width]"""
import pathlib, sys
from PIL import Image
# share of the picture that is kept, and how far down its middle sits
CROP = {'bicycle': (.5, .5), 'ebike': (.5, .5), 'scooter': (.52, .5), 'skateboard': (.34, .52), 'motorcycle': (.62, .5)}
src, dst, width = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 520
dst.mkdir(parents=True, exist_ok=True)
for f in sorted(src.glob('*.png')):
    im = Image.open(f).convert('RGB'); k, cy = CROP.get(f.stem, (1, .5) if f.stem.startswith('home-') else (.74, .52)); w, h = im.width * k, im.height * k; x, y = (im.width - w) * .5, min(im.height - h, max(0, im.height * cy - h / 2))
    im = im.crop((round(x), round(y), round(x + w), round(y + h))).resize((width, round(width * 9 / 16)), Image.LANCZOS); im.save(dst / (f.stem + '.webp'), quality=80, method=6); print(f.stem, (dst / (f.stem + '.webp')).stat().st_size)
