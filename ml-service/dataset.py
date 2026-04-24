import os
import xml.etree.ElementTree as ET
import cv2
import numpy as np
import torch
from torch.utils.data import Dataset
from pathlib import Path
import logging

logger = logging.getLogger(__name__)

CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
CHAR2IDX = {c: i+1 for i, c in enumerate(CHARS)}  # 0 is reserved for CTC blank
IDX2CHAR = {i+1: c for i, c in enumerate(CHARS)}
NUM_CLASSES = len(CHARS) + 1

class NumberPlateDataset(Dataset):
    def __init__(self, data_dir: str, target_size=(128, 32)):
        """
        data_dir should be: data/number_plate_annos_ocr/
        """
        self.data_dir = Path(data_dir)
        self.image_dir = self.data_dir.parent / "number_plate_images_ocr" / "number_plate_images_ocr"
        self.anno_dir = self.data_dir / "number_plate_annos_ocr"
        self.target_size = target_size
        self.samples = []
        self._load_dataset()

    def _load_dataset(self):
        if not self.anno_dir.exists():
            logger.warning(f"Annotation dir {self.anno_dir} not found!")
            return

        for xml_file in self.anno_dir.glob("*.xml"):
            tree = ET.parse(xml_file)
            root = tree.getroot()
            filename = root.find("filename").text
            img_path = self.image_dir / filename
            
            if not img_path.exists():
                continue

            for obj in root.findall("object"):
                name = obj.find("name").text
                if name == "number_plate":
                    bbox = obj.find("bndbox")
                    xmin = int(float(bbox.find("xmin").text))
                    ymin = int(float(bbox.find("ymin").text))
                    xmax = int(float(bbox.find("xmax").text))
                    ymax = int(float(bbox.find("ymax").text))
                    
                    # Find OCR text if exists
                    plate_text = ""
                    attrs = obj.find("attributes")
                    if attrs is not None:
                        for attr in attrs.findall("attribute"):
                            if attr.find("name").text == "number_plate_text":
                                plate_text = attr.find("value").text
                                break
                    
                    if plate_text:
                        # Clean text
                        plate_text = "".join([c for c in plate_text.upper() if c in CHARS])
                        if plate_text:
                            self.samples.append({
                                'img_path': img_path,
                                'bbox': (xmin, ymin, xmax, ymax),
                                'text': plate_text
                            })
        
        logger.info(f"Loaded {len(self.samples)} plate crops with OCR labels.")

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        sample = self.samples[idx]
        
        # Load image
        img = cv2.imread(str(sample['img_path']))
        if img is None:
            # Return a dummy zero tensor if read fails
            return torch.zeros((1, self.target_size[1], self.target_size[0])), torch.tensor([]), 0

        # Crop plate
        xmin, ymin, xmax, ymax = sample['bbox']
        # clamp to image dims
        h, w = img.shape[:2]
        xmin, ymin = max(0, xmin), max(0, ymin)
        xmax, ymax = min(w, xmax), min(h, ymax)
        
        crop = img[ymin:ymax, xmin:xmax]
        if crop.size == 0:
            crop = np.zeros((self.target_size[1], self.target_size[0], 3), dtype=np.uint8)

        # Preprocess
        gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        resized = cv2.resize(gray, self.target_size)
        
        # Normalize to [-1, 1] for CRNN
        resized = resized.astype(np.float32) / 127.5 - 1.0
        
        # Shape: (C, H, w) -> (1, 32, 128)
        tensor_img = torch.from_numpy(resized).unsqueeze(0)

        # Text to indices
        target = [CHAR2IDX[c] for c in sample['text']]
        target_tensor = torch.tensor(target, dtype=torch.long)
        target_length = len(target)

        return tensor_img, target_tensor, target_length

def collate_fn(batch):
    images, targets, target_lengths = zip(*batch)
    images = torch.stack(images)
    targets = torch.cat(targets)
    target_lengths = torch.tensor(target_lengths, dtype=torch.long)
    return images, targets, target_lengths
