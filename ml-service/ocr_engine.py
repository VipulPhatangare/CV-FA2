import cv2
import logging
import easyocr
import torch
import numpy as np

logger = logging.getLogger(__name__)

class PlateOCR:
    """
    Robust Deep Learning OCR Engine.
    Uses custom ResNetCRNN if available, falls back to EasyOCR.
    """
    def __init__(self):
        logger.info("Initializing Custom ResNet CRNN Engine...")
        self.use_custom_crnn = True
        try:
            from train import CRNN
            from dataset import NUM_CLASSES
            self.model = CRNN(num_classes=NUM_CLASSES)
            self.model.load_state_dict(torch.load("model_weights.pth", map_location=torch.device('cpu')))
            self.model.eval()
            self.reader = None
            logger.info("✅ Custom ResNetCRNN loaded successfully!")
        except Exception as e:
            logger.error(f"Failed to load Custom ResNetCRNN: {str(e)}, falling back to EasyOCR.")
            self.use_custom_crnn = False
            try:
                self.reader = easyocr.Reader(['en'], gpu=False)
                logger.info("✅ EasyOCR Models loaded successfully and ready for any image!")
            except Exception as e2:
                logger.error(f"Failed to load EasyOCR: {str(e2)}")
                self.reader = None

    def recognize(self, image):
        """
        Extract text using Deep Learning OCR.
        Returns: plate_text (str), confidence (float)
        """
        if self.use_custom_crnn and getattr(self, 'model', None) is not None:
            try:
                from dataset import IDX2CHAR
                gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
                resized = cv2.resize(gray, (128, 32))
                resized = resized.astype(np.float32) / 127.5 - 1.0
                tensor_img = torch.from_numpy(resized).unsqueeze(0).unsqueeze(0) # (1, 1, 32, 128)
                
                with torch.no_grad():
                    outputs = self.model(tensor_img) # (1, w, num_classes)
                    
                _, preds = outputs.max(2) # (1, w)
                preds = preds[0]
                
                pred_str = ""
                prev_char = -1
                for p in preds:
                    p = p.item()
                    if p != 0 and p != prev_char:
                        pred_str += IDX2CHAR[p]
                    prev_char = p
                
                import re
                plate_text = re.sub(r'[^A-Z0-9]', '', pred_str.upper())
                if len(plate_text) >= 2:
                    return plate_text, 0.95
            except Exception as e:
                logger.error(f"Custom CRNN inference error: {str(e)}")
                return "UNKNOWN", 0.0

        if not self.use_custom_crnn and self.reader is not None:
            try:
                # Preprocess plate for better OCR
                gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
                # Resize (upscale) to improve small character detection
                gray = cv2.resize(gray, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
                
                # Run EasyOCR
                results = self.reader.readtext(
                    gray,
                    allowlist='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
                    paragraph=False,
                    mag_ratio=1.5
                )
                
                if not results:
                    return "UNKNOWN", 0.0

                # Sort results left to right
                results = sorted(results, key=lambda r: r[0][0][0])
                
                plate_text = ""
                total_conf = 0.0
                count = 0
                
                for (bbox, text, conf) in results:
                    plate_text += text
                    total_conf += conf
                    count += 1
                    
                avg_conf = total_conf / count if count > 0 else 0.0
                
                # Clean up text
                import re
                plate_text = re.sub(r'[^A-Z0-9]', '', plate_text.upper())
                
                if len(plate_text) >= 2:
                    return plate_text, float(avg_conf)
                    
            except Exception as e:
                logger.error(f"EasyOCR inference error: {str(e)}")
                
        return "UNKNOWN", 0.0

    def recognize_full_image(self, image):
        """Scans the entire image for text that looks like a number plate."""
        if self.reader is None:
            return "ERROR", 0.0, [0,0,0,0]
        
        try:
            results = self.reader.readtext(
                image,
                allowlist='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ',
                paragraph=False
            )
            
            best_text = ""
            best_conf = 0.0
            best_bbox = [0,0,0,0]
            
            for (bbox, text, conf) in results:
                import re
                cleaned = re.sub(r'[^A-Z0-9]', '', text.upper())
                # Basic heuristic: plates are usually 4 to 12 alphanumeric characters
                if 4 <= len(cleaned) <= 12:
                    if conf > best_conf:
                        best_conf = conf
                        best_text = cleaned
                        # bbox format: [[x1,y1],[x2,y1],[x2,y2],[x1,y2]]
                        xs = [p[0] for p in bbox]
                        ys = [p[1] for p in bbox]
                        best_bbox = [int(min(xs)), int(min(ys)), int(max(xs)), int(max(ys))]
                        
            return best_text, float(best_conf), best_bbox
        except Exception as e:
            logger.error(f"Full image OCR error: {str(e)}")
            return "UNKNOWN", 0.0, [0,0,0,0]
