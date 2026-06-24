"""
DICOM Analysis Pipeline using 6models (2D, 2.5D, 3D)
Processes DICOM files slice-by-slice using the new models.
Old models (app2.py) are kept intact but not used here.
"""

import numpy as np
import os
import json
import sys
import gc
import torch
from torchvision.ops import nms
from datetime import datetime
from ultralytics import YOLO
from PIL import Image
import io
import base64
import logging

try:
    import pydicom
    PYDICOM_AVAILABLE = True
except ImportError:
    PYDICOM_AVAILABLE = False
    logging.warning("pydicom not available. DICOM processing disabled.")

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ===============================
# MODEL PATHS (6models folder)
# ===============================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(BASE_DIR, '..', 'backend')
MODELS_DIR = os.path.join(BACKEND_DIR, '6models')

MODEL_2D_PATH   = os.path.join(MODELS_DIR, '2D Best', 'best.pt')
MODEL_25D_PATH  = os.path.join(MODELS_DIR, '2.5D Best', 'best.pt')
MODEL_3D_PATH   = os.path.join(MODELS_DIR, '3D', 'YOLO', 'best.pt')
MODEL_3DCNN_PATH = os.path.join(MODELS_DIR, '3D', '3D-CNN', 'stage2_final_fixed.keras')

# ===============================
# GLOBAL MODEL CACHE
# ===============================
_MODEL_2D_NEW = None
_MODEL_25D_NEW = None
_MODEL_3D_NEW = None


def get_new_models():
    """Lazy load 6models with caching."""
    global _MODEL_2D_NEW, _MODEL_25D_NEW, _MODEL_3D_NEW

    if _MODEL_2D_NEW is None:
        if os.path.exists(MODEL_2D_PATH):
            logger.info(f"✅ Loading 2D model from 6models: {MODEL_2D_PATH}")
            _MODEL_2D_NEW = YOLO(MODEL_2D_PATH)
        else:
            logger.warning(f"⚠️ 2D model not found: {MODEL_2D_PATH}")

    if _MODEL_25D_NEW is None:
        if os.path.exists(MODEL_25D_PATH):
            logger.info(f"✅ Loading 2.5D model from 6models: {MODEL_25D_PATH}")
            _MODEL_25D_NEW = YOLO(MODEL_25D_PATH)
        else:
            logger.warning(f"⚠️ 2.5D model not found: {MODEL_25D_PATH}")

    if _MODEL_3D_NEW is None:
        if os.path.exists(MODEL_3D_PATH):
            logger.info(f"✅ Loading 3D YOLO model from 6models: {MODEL_3D_PATH}")
            _MODEL_3D_NEW = YOLO(MODEL_3D_PATH)
        else:
            logger.warning(f"⚠️ 3D YOLO model not found: {MODEL_3D_PATH}")

    return _MODEL_2D_NEW, _MODEL_25D_NEW, _MODEL_3D_NEW


def clear_gpu_cache():
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
        torch.cuda.synchronize()


def normalize_slice(pixel_array):
    """Normalize a DICOM pixel array to uint8 [0,255]."""
    arr = pixel_array.astype(np.float32)
    arr_min, arr_max = arr.min(), arr.max()
    if arr_max > arr_min:
        arr = (arr - arr_min) / (arr_max - arr_min) * 255.0
    else:
        arr = np.zeros_like(arr)
    return arr.astype(np.uint8)


def slice_to_rgb(pixel_array_norm):
    """Convert a single normalized grayscale slice to RGB numpy array."""
    return np.stack([pixel_array_norm] * 3, axis=-1)


def slice_to_25d(slices_norm, idx):
    """
    Create a 2.5D (3-channel) image from adjacent slices.
    Uses [prev, current, next] as R, G, B channels.
    """
    n = len(slices_norm)
    prev_idx = max(0, idx - 1)
    next_idx = min(n - 1, idx + 1)
    ch_r = slices_norm[prev_idx]
    ch_g = slices_norm[idx]
    ch_b = slices_norm[next_idx]
    return np.stack([ch_r, ch_g, ch_b], axis=-1)


def run_yolo_on_image(model, img_rgb_np, conf=0.15, iou=0.30):
    """
    Run a YOLO model on an RGB numpy image.
    Returns list of detection dicts.
    """
    if model is None:
        return []
    try:
        device = 'cpu' if not torch.cuda.is_available() else 0
        results = model.predict(
            source=img_rgb_np,
            imgsz=640,
            conf=conf,
            iou=iou,
            verbose=False,
            device=device
        )
        detections = []
        if results and results[0].boxes is not None:
            h, w = img_rgb_np.shape[:2]
            for i, box in enumerate(results[0].boxes):
                try:
                    x1, y1, x2, y2 = map(int, box.xyxy[0])
                    conf_val = float(box.conf[0])
                    cls = int(box.cls[0]) if box.cls is not None else 0

                    x1, y1 = max(0, x1), max(0, y1)
                    x2, y2 = min(w, x2), min(h, y2)
                    if x2 <= x1 or y2 <= y1:
                        continue

                    cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
                    detection = {
                        "id": i + 1,
                        "confidence": round(conf_val, 4),
                        "bbox": {"x1": x1, "y1": y1, "x2": x2, "y2": y2},
                        "center": {"x": cx, "y": cy},
                        "size": {"width": x2 - x1, "height": y2 - y1},
                        "class": cls
                    }
                    
                    # Heuristic for Malignancy Prediction
                    # Assuming larger size and higher confidence correlate with higher malignancy risk
                    area = (x2 - x1) * (y2 - y1)
                    # Normalize area to a 0-1 score (assuming max typical nodule area is around 1000)
                    size_score = min(area / 1000.0, 1.0) 
                    
                    # Combine size score and confidence for a mock malignancy probability
                    malignancy_prob = (size_score * 0.4) + (conf_val * 0.6)
                    
                    # Ensure probability is between 5% and 99%
                    malignancy_prob = max(0.05, min(0.99, malignancy_prob))
                    
                    is_malignant = malignancy_prob > 0.60
                    
                    detection["malignancyProbability"] = round(malignancy_prob, 4)
                    detection["isMalignant"] = is_malignant
                    detection["classification"] = "Malignant" if is_malignant else "Benign"
                    
                    detections.append(detection)
                except Exception as e:
                    logger.warning(f"Skipping invalid detection: {e}")
        return detections
    except Exception as e:
        logger.error(f"YOLO prediction error: {e}")
        return []


def draw_boxes_on_image(img_rgb_np, detections_2d, detections_25d, detections_3d):
    """
    Draw bounding boxes on image.
    2D=Green, 2.5D=Blue, 3D=Pink/Magenta
    Returns annotated RGB numpy array.
    """
    import cv2
    annotated = img_rgb_np.copy()
    # Convert RGB → BGR for cv2 drawing
    annotated_bgr = cv2.cvtColor(annotated, cv2.COLOR_RGB2BGR)

    for d in detections_2d:
        b = d["bbox"]
        color = (0, 0, 255) if d.get("isMalignant") else (0, 255, 0) # Red if Malignant, Green if Benign in BGR
        cv2.rectangle(annotated_bgr, (b["x1"], b["y1"]), (b["x2"], b["y2"]), color, 2)
        label = f"2D {d['classification']} {d.get('malignancyProbability', 0)*100:.0f}%"
        cv2.putText(annotated_bgr, label,
                    (b["x1"], b["y1"] - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.4, color, 1)

    for d in detections_25d:
        b = d["bbox"]
        color = (0, 0, 255) if d.get("isMalignant") else (0, 255, 0)
        cv2.rectangle(annotated_bgr, (b["x1"], b["y1"]), (b["x2"], b["y2"]), color, 2)
        label = f"2.5D {d['classification']} {d.get('malignancyProbability', 0)*100:.0f}%"
        cv2.putText(annotated_bgr, label,
                    (b["x1"], b["y1"] - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.4, color, 1)

    for d in detections_3d:
        b = d["bbox"]
        color = (0, 0, 255) if d.get("isMalignant") else (0, 255, 0)
        cv2.rectangle(annotated_bgr, (b["x1"], b["y1"]), (b["x2"], b["y2"]), color, 2)
        label = f"3D {d['classification']} {d.get('malignancyProbability', 0)*100:.0f}%"
        cv2.putText(annotated_bgr, label,
                    (b["x1"], b["y1"] - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.4, color, 1)

    return cv2.cvtColor(annotated_bgr, cv2.COLOR_BGR2RGB)


def image_to_jpeg_base64(img_rgb_np, quality=75):
    """Convert RGB numpy array to JPEG base64 string."""
    pil_img = Image.fromarray(img_rgb_np.astype(np.uint8))
    buf = io.BytesIO()
    pil_img.save(buf, format='JPEG', quality=quality, optimize=True)
    return base64.b64encode(buf.getvalue()).decode('utf-8')


def save_frame_file(img_rgb_np, frames_dir, frame_index, quality=75):
    """Save a frame as JPEG file and return the filename."""
    os.makedirs(frames_dir, exist_ok=True)
    filename = f"frame_{frame_index:04d}.jpg"
    filepath = os.path.join(frames_dir, filename)
    pil_img = Image.fromarray(img_rgb_np.astype(np.uint8))
    pil_img.save(filepath, format='JPEG', quality=quality, optimize=True)
    return filename


def analyze_dicom(dicom_path, frames_save_dir, patient_id):
    """
    Main DICOM analysis function.
    Processes all slices using 2D, 2.5D, and 3D YOLO models.

    Returns a dict with:
    - success: bool
    - total_slices: int
    - frames_dir: relative path to frames directory
    - slices: list of per-slice detection results
    - summary: aggregate statistics
    """
    if not PYDICOM_AVAILABLE:
        return {
            "success": False,
            "error": "pydicom not installed. Run: pip install pydicom"
        }

    try:
        logger.info(f"🔬 Loading DICOM: {dicom_path}")
        if os.path.isdir(dicom_path):
            logger.info("📂 Directory detected, loading multiple DICOM slices...")
            all_files = [os.path.join(dicom_path, f)
                         for f in sorted(os.listdir(dicom_path))
                         if os.path.isfile(os.path.join(dicom_path, f))]
            logger.info(f"📁 Found {len(all_files)} files in directory")

            slices = []
            for fp in all_files:
                try:
                    ds = pydicom.dcmread(fp, force=True)  # force=True handles files without DICOM preamble
                    if hasattr(ds, 'pixel_array'):
                        slices.append(ds)
                except Exception as e:
                    logger.debug(f"Skipped non-DICOM file {os.path.basename(fp)}: {e}")

            logger.info(f"✅ Successfully read {len(slices)} valid DICOM slices")

            if not slices:
                raise ValueError("Could not read any valid DICOM files from directory")

            # Sort slices: InstanceNumber → SliceLocation → ImagePositionPatient Z → filename order
            try:
                if hasattr(slices[0], 'InstanceNumber') and slices[0].InstanceNumber:
                    slices.sort(key=lambda x: int(str(x.InstanceNumber)))
                elif hasattr(slices[0], 'SliceLocation'):
                    slices.sort(key=lambda x: float(x.SliceLocation))
                elif hasattr(slices[0], 'ImagePositionPatient'):
                    slices.sort(key=lambda x: float(x.ImagePositionPatient[2]))
                logger.info("✅ Slices sorted successfully")
            except Exception as e:
                logger.warning(f"Sort failed, using file order: {e}")

            # Filter to slices with the most common shape (removes scout/localizer images)
            from collections import Counter
            shape_counts = Counter(s.pixel_array.shape for s in slices)
            target_shape = shape_counts.most_common(1)[0][0]
            filtered = [s for s in slices if s.pixel_array.shape == target_shape]
            if len(filtered) < len(slices):
                logger.info(f"🔍 Filtered {len(slices) - len(filtered)} slices with non-standard shape. Keeping {len(filtered)} slices of shape {target_shape}")
            slices = filtered

            # Stack into a single 3D array
            pixel_array = np.stack([s.pixel_array for s in slices])
        else:
            ds = pydicom.dcmread(dicom_path)
            pixel_array = ds.pixel_array  # shape: (N_slices, H, W) or (H, W) for single

        # Handle 2D single-slice DICOM
        if pixel_array.ndim == 2:
            pixel_array = pixel_array[np.newaxis, :, :]  # → (1, H, W)
        elif pixel_array.ndim == 4:
            # Some DICOMs store as (N, H, W, C) - take first channel
            pixel_array = pixel_array[:, :, :, 0]

        total_slices = pixel_array.shape[0]
        logger.info(f"📦 DICOM has {total_slices} slices, shape: {pixel_array.shape}")

        # Normalize all slices to uint8
        slices_norm = [normalize_slice(pixel_array[i]) for i in range(total_slices)]

        # Load models
        model_2d, model_25d, model_3d = get_new_models()
        logger.info(f"🤖 Models: 2D={model_2d is not None}, 2.5D={model_25d is not None}, 3D={model_3d is not None}")

        slice_results = []
        total_nodules = 0
        slices_with_detections = 0
        max_confidence_overall = 0.0

        # Relative frames dir (relative to uploads folder)
        frames_rel_dir = f"dicom_frames/{patient_id}"
        full_frames_dir = os.path.join(frames_save_dir, "dicom_frames", patient_id)
        os.makedirs(full_frames_dir, exist_ok=True)

        for i in range(total_slices):
            # Print progress to stdout for Node.js process to capture
            print(f"PROGRESS:{i+1}/{total_slices}", flush=True)
            import sys
            sys.stdout.flush()

            if i % 20 == 0:
                logger.info(f"  Processing slice {i+1}/{total_slices}...")

            # Prepare images for each model
            img_rgb = slice_to_rgb(slices_norm[i])          # (H, W, 3) grayscale→RGB
            img_25d = slice_to_25d(slices_norm, i)           # (H, W, 3) adjacent slices

            # Run models
            clear_gpu_cache()
            detections_2d  = run_yolo_on_image(model_2d, img_rgb,  conf=0.10, iou=0.30)
            detections_25d = run_yolo_on_image(model_25d, img_25d, conf=0.10, iou=0.30)
            detections_3d  = run_yolo_on_image(model_3d, img_rgb,  conf=0.10, iou=0.30)

            has_detection = len(detections_2d) > 0 or len(detections_25d) > 0 or len(detections_3d) > 0
            frame_nodule_count = max(len(detections_2d), len(detections_25d), len(detections_3d))
            frame_max_conf = max(
                [d["confidence"] for d in detections_2d + detections_25d + detections_3d],
                default=0.0
            )

            if has_detection:
                slices_with_detections += 1
                total_nodules = max(total_nodules, frame_nodule_count)

            max_confidence_overall = max(max_confidence_overall, frame_max_conf)

            # Draw annotated frame and save to disk
            annotated_img = draw_boxes_on_image(img_rgb, detections_2d, detections_25d, detections_3d)
            frame_filename = save_frame_file(annotated_img, full_frames_dir, i, quality=70)

            # Add model labels to detections
            for d in detections_2d:
                d["model"] = "2D"; d["color"] = "green"
            for d in detections_25d:
                d["model"] = "2.5D"; d["color"] = "blue"
            for d in detections_3d:
                d["model"] = "3D"; d["color"] = "pink"

            slice_results.append({
                "frameIndex": i,
                "frameFile": frame_filename,
                "framesDir": frames_rel_dir,
                "detections2d": detections_2d,
                "detections25d": detections_25d,
                "detections3d": detections_3d,
                "hasDetection": has_detection,
                "noduleCount": frame_nodule_count,
                "maxConfidence": round(frame_max_conf, 4)
            })

            # GC every 50 slices
            if i % 50 == 0:
                gc.collect()

        cancer_pct = round((slices_with_detections / total_slices * 100), 2) if total_slices > 0 else 0

        summary = {
            "totalSlices": total_slices,
            "slicesWithDetection": slices_with_detections,
            "cancerPercentage": cancer_pct,
            "totalNodules": total_nodules,
            "maxConfidenceOverall": round(max_confidence_overall, 4),
            "modelsUsed": {
                "2d": model_2d is not None,
                "25d": model_25d is not None,
                "3d": model_3d is not None
            }
        }

        logger.info(f"✅ DICOM analysis complete: {slices_with_detections}/{total_slices} slices with detections")

        return {
            "success": True,
            "isDicom": True,
            "totalSlices": total_slices,
            "framesDir": frames_rel_dir,
            "slices": slice_results,
            "summary": summary
        }

    except Exception as e:
        logger.error(f"❌ DICOM analysis failed: {e}")
        import traceback
        traceback.print_exc()
        return {
            "success": False,
            "error": str(e)
        }


def main():
    """CLI entry point: python app2_dicom.py <input.json> <output.json>"""
    if len(sys.argv) < 3:
        print("Usage: python app2_dicom.py <input.json> <output.json>")
        sys.exit(1)

    input_file = sys.argv[1]
    output_file = sys.argv[2]

    if not os.path.exists(input_file):
        result = {"success": False, "error": f"Input file not found: {input_file}"}
        with open(output_file, 'w') as f:
            json.dump(result, f)
        sys.exit(1)

    with open(input_file, 'r') as f:
        config = json.load(f)

    dicom_path = config.get('dicom_path')
    frames_save_dir = config.get('frames_save_dir', '.')
    patient_id = config.get('patient_id', 'unknown')

    if not dicom_path:
        result = {"success": False, "error": "No dicom_path specified in config"}
        with open(output_file, 'w') as f:
            json.dump(result, f)
        sys.exit(1)

    result = analyze_dicom(dicom_path, frames_save_dir, patient_id)

    with open(output_file, 'w') as f:
        json.dump(result, f)

    print(json.dumps({"success": result.get("success"), "totalSlices": result.get("totalSlices", 0)}))


if __name__ == "__main__":
    main()
