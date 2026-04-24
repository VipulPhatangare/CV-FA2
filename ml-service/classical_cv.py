"""
Classical Computer Vision Module
Thresholding, Region Growing, Canny, Harris Corners, Perspective Correction
"""
import cv2
import numpy as np
from typing import List, Tuple, Dict, Optional
import base64


class ClassicalCV:
    """All classical CV methods for number plate localization."""

    # ── Preprocessing ────────────────────────────────────────────────────────

    def preprocess(self, img: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Convert to gray, apply CLAHE, return (gray, equalized, color_copy)."""
        color = img.copy()
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        equalized = clahe.apply(gray)
        return gray, equalized, color

    # ── Thresholding ─────────────────────────────────────────────────────────

    def otsu_threshold(self, gray: np.ndarray) -> np.ndarray:
        """Otsu's global thresholding + morphological cleaning."""
        blur = cv2.GaussianBlur(gray, (5, 5), 0)
        _, thresh = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        # Morphological operations to clean
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 3))
        morph = cv2.morphologyEx(thresh, cv2.MORPH_CLOSE, kernel)
        morph = cv2.morphologyEx(morph, cv2.MORPH_OPEN, kernel)
        return morph

    def adaptive_threshold(self, gray: np.ndarray) -> np.ndarray:
        """Adaptive Gaussian thresholding."""
        blur = cv2.GaussianBlur(gray, (3, 3), 0)
        adaptive = cv2.adaptiveThreshold(
            blur, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
            cv2.THRESH_BINARY_INV, 15, 4
        )
        return adaptive

    # ── Region Growing ───────────────────────────────────────────────────────

    def region_growing(self, gray: np.ndarray, seed: Optional[Tuple[int, int]] = None,
                       threshold: int = 30) -> np.ndarray:
        """
        Region growing from brightest seed point.
        Returns binary mask of grown region.
        """
        h, w = gray.shape
        if seed is None:
            # Find brightest pixel as seed
            _, _, _, max_loc = cv2.minMaxLoc(gray)
            seed = max_loc  # (x, y)

        visited = np.zeros((h, w), dtype=np.uint8)
        result = np.zeros((h, w), dtype=np.uint8)
        seed_val = int(gray[seed[1], seed[0]])

        stack = [seed]
        while stack:
            x, y = stack.pop()
            if x < 0 or x >= w or y < 0 or y >= h:
                continue
            if visited[y, x]:
                continue
            visited[y, x] = 1
            if abs(int(gray[y, x]) - seed_val) <= threshold:
                result[y, x] = 255
                for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and not visited[ny, nx]:
                        stack.append((nx, ny))

        return result

    # ── Edge Detection ───────────────────────────────────────────────────────

    def canny_edges(self, gray: np.ndarray) -> np.ndarray:
        """Canny edge detection with automatic threshold."""
        blur = cv2.GaussianBlur(gray, (5, 5), 1.4)
        median = np.median(gray)
        sigma = 0.33
        lo = max(0, int((1 - sigma) * median))
        hi = min(255, int((1 + sigma) * median))
        edges = cv2.Canny(blur, lo, hi)
        return edges

    def find_plate_contours(self, edges: np.ndarray, min_area: int = 500) -> List[np.ndarray]:
        """
        Find contours matching plate aspect ratio (3:1 to 6:1).
        Returns list of bounding rects [x, y, w, h].
        """
        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        candidates = []
        for cnt in contours:
            area = cv2.contourArea(cnt)
            if area < min_area:
                continue
            x, y, w, h = cv2.boundingRect(cnt)
            if h == 0:
                continue
            ar = w / h
            if 2.0 <= ar <= 8.0:  # Typical Indian plate aspect ratio
                candidates.append(cnt)
        return sorted(candidates, key=cv2.contourArea, reverse=True)

    # ── Corner Detection ─────────────────────────────────────────────────────

    def harris_corners(self, gray: np.ndarray) -> np.ndarray:
        """Harris corner detection. Returns visualization image."""
        gray_f = np.float32(gray)
        harris = cv2.cornerHarris(gray_f, blockSize=2, ksize=3, k=0.04)
        harris = cv2.dilate(harris, None)
        corners_vis = cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)
        corners_vis[harris > 0.01 * harris.max()] = [0, 0, 255]
        return corners_vis

    def get_corner_points(self, gray: np.ndarray, max_corners: int = 50) -> np.ndarray:
        """Shi-Tomasi corner points (more stable than Harris for plate corners)."""
        corners = cv2.goodFeaturesToTrack(
            gray, maxCorners=max_corners,
            qualityLevel=0.01, minDistance=10
        )
        return corners  # shape: (N, 1, 2)

    # ── Perspective Correction ───────────────────────────────────────────────

    def order_points(self, pts: np.ndarray) -> np.ndarray:
        """Order 4 corner points: top-left, top-right, bottom-right, bottom-left."""
        rect = np.zeros((4, 2), dtype=np.float32)
        s = pts.sum(axis=1)
        rect[0] = pts[np.argmin(s)]
        rect[2] = pts[np.argmax(s)]
        diff = np.diff(pts, axis=1)
        rect[1] = pts[np.argmin(diff)]
        rect[3] = pts[np.argmax(diff)]
        return rect

    def four_point_transform(self, img: np.ndarray, pts: np.ndarray) -> np.ndarray:
        """Apply perspective correction given 4 corner points."""
        rect = self.order_points(pts)
        (tl, tr, br, bl) = rect

        widthA = np.linalg.norm(br - bl)
        widthB = np.linalg.norm(tr - tl)
        maxWidth = max(int(widthA), int(widthB))

        heightA = np.linalg.norm(tr - br)
        heightB = np.linalg.norm(tl - bl)
        maxHeight = max(int(heightA), int(heightB))

        if maxWidth <= 0 or maxHeight <= 0:
            return img

        dst = np.array([
            [0, 0], [maxWidth - 1, 0],
            [maxWidth - 1, maxHeight - 1], [0, maxHeight - 1]
        ], dtype=np.float32)

        M = cv2.getPerspectiveTransform(rect, dst)
        warped = cv2.warpPerspective(img, M, (maxWidth, maxHeight))
        return warped

    def perspective_correct_plate(self, img: np.ndarray, bbox: List[int]) -> Optional[np.ndarray]:
        """
        Attempt perspective correction on a detected plate region.
        bbox: [xmin, ymin, xmax, ymax]
        """
        xmin, ymin, xmax, ymax = bbox
        plate_roi = img[ymin:ymax, xmin:xmax]
        if plate_roi.size == 0:
            return None

        gray_roi = cv2.cvtColor(plate_roi, cv2.COLOR_BGR2GRAY)
        blur = cv2.GaussianBlur(gray_roi, (5, 5), 0)
        edges = cv2.Canny(blur, 50, 150)

        # Find approximate quadrilateral
        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            return plate_roi

        largest = max(contours, key=cv2.contourArea)
        peri = cv2.arcLength(largest, True)
        approx = cv2.approxPolyDP(largest, 0.02 * peri, True)

        if len(approx) == 4:
            pts = approx.reshape(4, 2).astype(np.float32)
            corrected = self.four_point_transform(plate_roi, pts)
            return corrected

        return plate_roi

    # ── Full Pipeline (all stages) ───────────────────────────────────────────

    def run_all_stages(self, img: np.ndarray) -> Dict[str, str]:
        """
        Run all classical CV stages and return base64 images for each.
        Used for the dashboard's 'CV Stages' visualization.
        """
        def to_b64(frame):
            if len(frame.shape) == 2:
                frame = cv2.cvtColor(frame, cv2.COLOR_GRAY2BGR)
            small = cv2.resize(frame, (320, 240))
            _, buf = cv2.imencode('.jpg', small, [cv2.IMWRITE_JPEG_QUALITY, 70])
            return base64.b64encode(buf).decode('utf-8')

        gray, equalized, color = self.preprocess(img)
        thresh = self.otsu_threshold(equalized)
        adaptive = self.adaptive_threshold(gray)
        edges = self.canny_edges(equalized)
        contours_vis = color.copy()
        candidates = self.find_plate_contours(edges)
        if candidates:
            cv2.drawContours(contours_vis, candidates[:3], -1, (0, 255, 255), 3)
        corners_vis = self.harris_corners(gray)

        # Region growing
        h, w = gray.shape
        seed = (w // 2, h // 2)
        grown = self.region_growing(gray, seed=seed)

        return {
            "original":     to_b64(img),
            "grayscale":    to_b64(gray),
            "equalized":    to_b64(equalized),
            "thresholded":  to_b64(thresh),
            "adaptive":     to_b64(adaptive),
            "edges":        to_b64(edges),
            "contours":     to_b64(contours_vis),
            "corners":      to_b64(corners_vis),
            "region_grown": to_b64(grown),
        }
