"""사수 앱 아이콘 만들기 (npm run icons).

짙은 남색 둥근 사각형 위에 초록 프롬프트(>)와 흰 커서(_) — 화면의 SasuMark 와 같은 모양.
4배 크기로 그린 뒤 줄여서 가장자리를 부드럽게 한다.
"""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
BG = (15, 23, 32, 255)
GREEN = (61, 220, 151, 255)
WHITE = (230, 237, 243, 255)
SS = 4  # 슈퍼샘플링 배수


def draw_mark(size: int, *, maskable: bool) -> Image.Image:
    big = size * SS
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        # 마스크 아이콘: 바탕을 꽉 채우고, 그림은 가운데 안전 영역(80%) 안에
        d.rectangle([0, 0, big, big], fill=BG)
        scale, off = 0.62, big * 0.19
    else:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=big * 0.25, fill=BG)
        scale, off = 1.0, 0

    # 72x72 기준 좌표 (AccessGate.tsx 의 SVG 와 같음)
    def p(x: float, y: float):
        return (off + x / 72 * big * scale, off + y / 72 * big * scale)

    stroke = 6 / 72 * big * scale
    pts = [p(18, 24), p(30, 36), p(18, 48)]
    d.line(pts, fill=GREEN, width=round(stroke), joint="curve")
    r = stroke / 2
    for x, y in (pts[0], pts[2]):  # 둥근 끝
        d.ellipse([x - r, y - r, x + r, y + r], fill=GREEN)
    x0, y0 = p(36, 44)
    x1, y1 = p(54, 50)
    d.rounded_rectangle([x0, y0, x1, y1], radius=(y1 - y0) / 2, fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    targets = {
        "favicon-64.png": (64, False),
        "icon-192.png": (192, False),
        "icon-512.png": (512, False),
        "icon-maskable-512.png": (512, True),
        "apple-touch-icon.png": (180, True),  # iOS 는 둥글게 자르므로 꽉 찬 바탕
    }
    for name, (size, maskable) in targets.items():
        draw_mark(size, maskable=maskable).save(OUT / name, optimize=True)
        print("made", name)


if __name__ == "__main__":
    main()
