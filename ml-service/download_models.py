import os
import urllib.request
import zipfile
import time
from pathlib import Path
import ssl

# Bypass SSL verification issues if any
ssl._create_default_https_context = ssl._create_unverified_context

MODEL_DIR = Path.home() / ".EasyOCR" / "model"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

MODELS = {
    "craft_mlt_25k.zip": "https://github.com/JaidedAI/EasyOCR/releases/download/v1.3/craft_mlt_25k.zip",
    "english_g2.zip": "https://github.com/JaidedAI/EasyOCR/releases/download/v1.3/english_g2.zip"
}

def download_with_retry(url, dest_path, retries=5):
    for attempt in range(retries):
        try:
            print(f"Downloading {dest_path.name} (Attempt {attempt+1}/{retries})...")
            # urlretrieve handles chunking automatically
            urllib.request.urlretrieve(url, dest_path)
            print(f"✅ Successfully downloaded {dest_path.name}")
            return True
        except Exception as e:
            print(f"❌ Error downloading: {e}")
            time.sleep(3)
    return False

for filename, url in MODELS.items():
    zip_path = MODEL_DIR / filename
    extracted_name = filename.replace(".zip", ".pth")
    
    if (MODEL_DIR / extracted_name).exists():
        print(f"✅ Model {extracted_name} already exists. Skipping download.")
        continue
        
    success = download_with_retry(url, zip_path)
    if success:
        print(f"Extracting {filename}...")
        with zipfile.ZipFile(zip_path, 'r') as zip_ref:
            zip_ref.extractall(MODEL_DIR)
        os.remove(zip_path)

print("All EasyOCR models are ready to use!")
