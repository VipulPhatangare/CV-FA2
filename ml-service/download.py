import easyocr
import time
import ssl
import urllib.request

# Bypass SSL verification
ssl._create_default_https_context = ssl._create_unverified_context

print("========================================")
print("Starting Resilient EasyOCR Downloader")
print("This will auto-resume if your connection drops.")
print("========================================")

success = False
attempts = 0

while not success and attempts < 10:
    attempts += 1
    try:
        print(f"\n[Attempt {attempts}/10] Connecting to download servers...")
        reader = easyocr.Reader(['en'], gpu=False)
        print("\n✅ SUCCESS! Models downloaded and extracted correctly.")
        success = True
    except Exception as e:
        print(f"❌ Connection dropped: {e}")
        print("Retrying in 5 seconds...")
        time.sleep(5)

if not success:
    print("Could not download models after 10 attempts.")
