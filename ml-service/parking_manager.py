"""
Parking Manager — Zone assignment, entry/exit tracking, analytics
Uses in-memory store with JSON persistence.
"""
import json
import time
import hashlib
from datetime import datetime, timedelta
from typing import List, Dict, Optional
from pathlib import Path
from Levenshtein import distance as lev_distance
import logging

logger = logging.getLogger(__name__)

PERSISTENCE_FILE = Path(__file__).parent / "parking_log.json"

# Define parking zones as regions of the image (proportional)
ZONES = {
    "Zone A": {"x_range": (0.0, 0.33),  "y_range": (0.0, 0.5),  "capacity": 10},
    "Zone B": {"x_range": (0.33, 0.66), "y_range": (0.0, 0.5),  "capacity": 10},
    "Zone C": {"x_range": (0.66, 1.0),  "y_range": (0.0, 0.5),  "capacity": 10},
    "Zone D": {"x_range": (0.0, 0.33),  "y_range": (0.5, 1.0),  "capacity": 10},
    "Zone E": {"x_range": (0.33, 0.66), "y_range": (0.5, 1.0),  "capacity": 10},
    "Zone F": {"x_range": (0.66, 1.0),  "y_range": (0.5, 1.0),  "capacity": 10},
}


class ParkingManager:
    """Manages parking lot state, zone assignment, and analytics."""

    def __init__(self):
        self.history: List[Dict] = []
        self.active_plates: Dict[str, Dict] = {}  # plate_text → {zone, entry_time}
        self.dedup_window_sec = 30  # ignore same plate within 30 seconds
        self._load_persistence()

    def _load_persistence(self):
        """Load history from disk if exists."""
        try:
            if PERSISTENCE_FILE.exists():
                with open(PERSISTENCE_FILE, 'r') as f:
                    data = json.load(f)
                    self.history = data.get("history", [])[-500:]  # keep last 500
                    self.active_plates = data.get("active_plates", {})
        except Exception as e:
            logger.warning(f"Could not load parking persistence: {e}")

    def _save_persistence(self):
        """Save state to disk."""
        try:
            with open(PERSISTENCE_FILE, 'w') as f:
                json.dump({
                    "history": self.history[-500:],
                    "active_plates": self.active_plates
                }, f, indent=2, default=str)
        except Exception as e:
            logger.warning(f"Could not save parking persistence: {e}")

    def assign_zone(self, bbox: List[int], img_shape: tuple) -> str:
        """Assign parking zone based on plate bounding box position in image."""
        h, w = img_shape[:2]
        xmin, ymin, xmax, ymax = bbox
        cx = ((xmin + xmax) / 2) / w
        cy = ((ymin + ymax) / 2) / h

        for zone_name, zone_def in ZONES.items():
            x0, x1 = zone_def["x_range"]
            y0, y1 = zone_def["y_range"]
            if x0 <= cx < x1 and y0 <= cy < y1:
                return zone_name

        return "Zone Unknown"

    def _is_duplicate(self, plate_text: str) -> bool:
        """Check if same plate was seen recently (deduplication)."""
        if not self.history:
            return False
        now = time.time()
        cutoff = now - self.dedup_window_sec
        for entry in reversed(self.history):
            try:
                entry_time = datetime.fromisoformat(entry['timestamp']).timestamp()
            except Exception:
                continue
            if entry_time < cutoff:
                break
            # Exact match
            if entry['plate_text'] == plate_text:
                return True
            # Levenshtein near-duplicate (typos)
            if lev_distance(entry['plate_text'], plate_text) <= 1:
                return True
        return False

    def log_detection(self, plate_text: str, zone: str, timestamp: str):
        """Log a new plate detection. Handles deduplication and entry/exit logic."""
        if self._is_duplicate(plate_text):
            return

        record = {
            "plate_text": plate_text,
            "zone": zone,
            "timestamp": timestamp,
            "id": hashlib.md5(f"{plate_text}{timestamp}".encode()).hexdigest()[:8]
        }

        # Entry/exit logic
        if plate_text in self.active_plates:
            entry_info = self.active_plates[plate_text]
            try:
                entry_dt = datetime.fromisoformat(entry_info['entry_time'])
                exit_dt = datetime.fromisoformat(timestamp)
                duration_min = (exit_dt - entry_dt).total_seconds() / 60
                record['event'] = 'EXIT'
                record['duration_minutes'] = round(duration_min, 1)
            except Exception:
                record['event'] = 'EXIT'
                record['duration_minutes'] = 0
            del self.active_plates[plate_text]
        else:
            record['event'] = 'ENTRY'
            record['duration_minutes'] = None
            self.active_plates[plate_text] = {
                'zone': zone,
                'entry_time': timestamp
            }

        self.history.append(record)
        self._save_persistence()
        logger.info(f"Logged: {plate_text} → {zone} [{record['event']}]")

    def get_status(self) -> Dict:
        """Current occupancy per zone."""
        zone_counts = {zone: 0 for zone in ZONES}
        for plate, info in self.active_plates.items():
            z = info.get('zone', 'Zone Unknown')
            if z in zone_counts:
                zone_counts[z] += 1

        zones_info = []
        total_occupied = 0
        total_capacity = 0
        for zone_name, count in zone_counts.items():
            cap = ZONES.get(zone_name, {}).get('capacity', 10)
            total_occupied += count
            total_capacity += cap
            zones_info.append({
                "zone": zone_name,
                "occupied": count,
                "capacity": cap,
                "occupancy_pct": round(count / cap * 100, 1)
            })

        return {
            "zones": zones_info,
            "total_occupied": total_occupied,
            "total_capacity": total_capacity,
            "total_occupancy_pct": round(total_occupied / max(total_capacity, 1) * 100, 1),
            "active_plates": list(self.active_plates.keys()),
            "timestamp": datetime.now().isoformat()
        }

    def get_history(self, limit: int = 50) -> List[Dict]:
        """Recent detection history."""
        return list(reversed(self.history[-limit:]))

    def get_analytics(self) -> Dict:
        """Aggregated analytics."""
        if not self.history:
            return {
                "total_detections": 0,
                "total_entries": 0,
                "total_exits": 0,
                "avg_duration_minutes": 0,
                "hourly_counts": [],
                "zone_popularity": [],
                "peak_hour": None,
                "unique_plates": 0
            }

        entries = [h for h in self.history if h.get('event') == 'ENTRY']
        exits = [h for h in self.history if h.get('event') == 'EXIT']
        durations = [h['duration_minutes'] for h in exits if h.get('duration_minutes') is not None]
        avg_duration = round(sum(durations) / len(durations), 1) if durations else 0

        # Hourly counts
        hourly = {}
        for record in self.history:
            try:
                dt = datetime.fromisoformat(record['timestamp'])
                hour_key = dt.strftime('%Y-%m-%d %H:00')
                hourly[hour_key] = hourly.get(hour_key, 0) + 1
            except Exception:
                pass

        hourly_list = [{"hour": k, "count": v} for k, v in sorted(hourly.items())]
        peak_hour = max(hourly_list, key=lambda x: x['count'])['hour'] if hourly_list else None

        # Zone popularity
        zone_pop = {}
        for record in self.history:
            z = record.get('zone', 'Unknown')
            zone_pop[z] = zone_pop.get(z, 0) + 1
        zone_pop_list = sorted(
            [{"zone": k, "count": v} for k, v in zone_pop.items()],
            key=lambda x: x['count'], reverse=True
        )

        unique_plates = len(set(h['plate_text'] for h in self.history))

        return {
            "total_detections": len(self.history),
            "total_entries": len(entries),
            "total_exits": len(exits),
            "avg_duration_minutes": avg_duration,
            "hourly_counts": hourly_list[-24:],  # last 24 hours
            "zone_popularity": zone_pop_list,
            "peak_hour": peak_hour,
            "unique_plates": unique_plates
        }
