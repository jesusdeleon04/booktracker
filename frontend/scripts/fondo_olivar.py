"""Compone el fondo del olivar a partir de la captura de referencia (1344x756).

    python frontend/scripts/fondo_olivar.py <captura.png>

La captura trae el navegador y una tarjeta en el centro: se recortan y se unen los dos lados del paisaje.
Con la imagen original (sin tarjeta) basta guardarla como frontend/public/tertulia/olivar.webp.
"""
import os
import sys

import cv2
import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "tertulia", "olivar.webp")

shot = cv2.imread(sys.argv[1])
assert shot.shape[1::-1] == (1344, 756), "se esperaba la captura de 1344x756"
arrow = np.zeros(shot.shape[:2], np.uint8)
cv2.rectangle(arrow, (22, 118), (52, 142), 255, -1)
view = cv2.inpaint(shot, arrow, 5, cv2.INPAINT_TELEA)[96:752]
left, right, over = view[:, :443], view[:, 902:], 90
ramp = np.linspace(0, 1, over)
ramp = (ramp * ramp * (3 - 2 * ramp))[None, :, None]
seam = (left[:, -over:] * (1 - ramp) + right[:, :over] * ramp).astype(np.uint8)
joined = np.hstack([left[:, :-over], seam, right[:, over:]])
big = cv2.resize(joined, None, fx=2, fy=2, interpolation=cv2.INTER_LANCZOS4)
big = cv2.addWeighted(big, 1.35, cv2.GaussianBlur(big, (0, 0), 2.2), -0.35, 0)
cv2.imwrite(OUT, big, [cv2.IMWRITE_WEBP_QUALITY, 86])
print(big.shape[1], "x", big.shape[0])
