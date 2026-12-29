"""صورتان للاختبار: ورقة مائلة على خلفية داكنة، مرة JPG ومرة HEIC."""
import sys
from PIL import Image, ImageDraw
import pillow_heif
pillow_heif.register_heif_opener()
im = Image.effect_noise((1500, 2000), 12).point(lambda v: v // 2).convert('RGB')
d = ImageDraw.Draw(im)
d.polygon([(260, 330), (1200, 250), (1290, 1640), (330, 1730)], fill=(240, 238, 230))
for y in range(480, 1500, 70):
    d.line((420, y, 1130, y - 60), fill=(30, 30, 30), width=16)
im.save(sys.argv[1] + '/one.jpg', quality=95)
im.save(sys.argv[1] + '/two.heic', quality=95)
