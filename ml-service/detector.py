"""
Plate Detector Module
Uses OpenCV classical CV for candidate localization.
CPU-friendly: no GPU required.
"""
import cv2
import numpy as np
from typing import List, Dict, Tuple
import logging

logger = logging.getLogger(__name__)


class PlateDetector:
    """
    Two-stage plate detector:
    1. Classical CV: thresholding + contour filtering for fast candidates
    2. Optional: confidence scoring using edge density
    """

    def __init__(self):
        self.min_plate_area = 800
        self.min_ar = 2.0    # min aspect ratio for plate
        self.max_ar = 8.0    # max aspect ratio for plate
        logger.info("PlateDetector initialized (CPU classical CV mode)")

    def preprocess(self, img: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
        """Return (gray, equalized)."""
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        eq = clahe.apply(gray)
        return gray, eq

    def get_candidates(self, img: np.ndarray) -> List[Dict]:
        """
        Extract plate candidate bounding boxes using multiple CV approaches.
        Returns list of {bbox, confidence, method}.
        """
        h, w = img.shape[:2]
        gray, eq = self.preprocess(img)
        candidates = []

        # ── Method 1: Otsu Threshold + Contours ──────────────────────────────
        blur = cv2.GaussianBlur(eq, (5, 5), 0)
        _, thresh = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (17, 3))
        dilated = cv2.dilate(thresh, kernel, iterations=1)
        contours, _ = cv2.findContours(dilated, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for cnt in contours:
            x, y, cw, ch = cv2.boundingRect(cnt)
            area = cw * ch
            if area < self.min_plate_area:
                continue
            ar = cw / (ch + 1e-5)
            if self.min_ar <= ar <= self.max_ar:
                conf = self._edge_density_score(gray, x, y, cw, ch)
                candidates.append({
                    "bbox": [x, y, x + cw, y + ch],
                    "confidence": conf,
                    "method": "otsu_contour"
                })

        # ── Method 2: Sobel + Morphology ─────────────────────────────────────
        sobel_x = cv2.Sobel(eq, cv2.CV_64F, 1, 0, ksize=3)
        sobel_x = np.abs(sobel_x).astype(np.uint8)
        _, sobel_thresh = cv2.threshold(sobel_x, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        kernel2 = cv2.getStructuringElement(cv2.MORPH_RECT, (22, 3))
        closed = cv2.morphologyEx(sobel_thresh, cv2.MORPH_CLOSE, kernel2)
        contours2, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for cnt in contours2:
            x, y, cw, ch = cv2.boundingRect(cnt)
            area = cw * ch
            if area < self.min_plate_area:
                continue
            ar = cw / (ch + 1e-5)
            if self.min_ar <= ar <= self.max_ar:
                conf = self._edge_density_score(gray, x, y, cw, ch)
                candidates.append({
                    "bbox": [x, y, x + cw, y + ch],
                    "confidence": conf,
                    "method": "sobel_morph"
                })

        # ── Method 3: Canny + Contours ────────────────────────────────────────
        edges = cv2.Canny(eq, 100, 200)
        kernel3 = cv2.getStructuringElement(cv2.MORPH_RECT, (15, 3))
        closed3 = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, kernel3)
        contours3, _ = cv2.findContours(closed3, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for cnt in contours3:
            x, y, cw, ch = cv2.boundingRect(cnt)
            area = cw * ch
            if area < self.min_plate_area:
                continue
            ar = cw / (ch + 1e-5)
            if self.min_ar <= ar <= self.max_ar:
                conf = self._edge_density_score(gray, x, y, cw, ch)
                candidates.append({
                    "bbox": [x, y, x + cw, y + ch],
                    "confidence": conf,
                    "method": "canny_contour"
                })

        return candidates

    def _edge_density_score(self, gray: np.ndarray, x: int, y: int,
                            cw: int, ch: int) -> float:
        """
        Score a candidate region by its edge density.
        High edge density → likely contains text (plate characters).
        """
        roi = gray[y:y+ch, x:x+cw]
        if roi.size == 0:
            return 0.0
        edges = cv2.Canny(roi, 50, 150)
        density = np.sum(edges > 0) / (roi.size + 1e-5)
        # Normalize to 0-1, clip
        score = min(density * 10, 1.0)
        return float(score)

    def nms(self, boxes: List[List[int]], scores: List[float],
            iou_threshold: float = 0.3) -> List[int]:
        """Non-Maximum Suppression."""
        if not boxes:
            return []
        boxes_np = np.array(boxes, dtype=np.float32)
        scores_np = np.array(scores, dtype=np.float32)

        x1, y1, x2, y2 = boxes_np[:,0], boxes_np[:,1], boxes_np[:,2], boxes_np[:,3]
        areas = (x2 - x1 + 1) * (y2 - y1 + 1)
        order = scores_np.argsort()[::-1]

        keep = []
        while order.size > 0:
            i = order[0]
            keep.append(i)
            ix1 = np.maximum(x1[i], x1[order[1:]])
            iy1 = np.maximum(y1[i], y1[order[1:]])
            ix2 = np.minimum(x2[i], x2[order[1:]])
            iy2 = np.minimum(y2[i], y2[order[1:]])
            w = np.maximum(0, ix2 - ix1 + 1)
            h = np.maximum(0, iy2 - iy1 + 1)
            inter = w * h
            iou = inter / (areas[i] + areas[order[1:]] - inter)
            order = order[1:][iou <= iou_threshold]

        return keep

    def detect(self, img: np.ndarray, conf_threshold: float = 0.1) -> List[Dict]:
        """
        Main detection method.
        Returns list of {bbox: [xmin,ymin,xmax,ymax], confidence, method}.
        """
        candidates = self.get_candidates(img)
        if not candidates:
            return []

        # Filter by confidence
        candidates = [c for c in candidates if c['confidence'] >= conf_threshold]
        if not candidates:
            return []

        boxes = [c['bbox'] for c in candidates]
        scores = [c['confidence'] for c in candidates]
        keep_idx = self.nms(boxes, scores, iou_threshold=0.3)

        result = [candidates[i] for i in keep_idx]
        
        # Sort by edge density confidence and only return the Top 1 candidate
        result = sorted(result, key=lambda x: x['confidence'], reverse=True)[:1]

        # Clamp bboxes to image bounds
        h, w = img.shape[:2]
        for r in result:
            r['bbox'][0] = max(0, r['bbox'][0])
            r['bbox'][1] = max(0, r['bbox'][1])
            r['bbox'][2] = min(w, r['bbox'][2])
            r['bbox'][3] = min(h, r['bbox'][3])

        logger.info(f"Detected {len(result)} plates from {len(candidates)} candidates")
        return result
