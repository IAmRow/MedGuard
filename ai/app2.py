import cv2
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

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ===============================
# GLOBAL MODEL CACHE (NOW WITH 4 MODELS)
# ===============================
_MODEL_2D = None
_MODEL_25D = None
_MODEL_GEN = None      # General model
_MODEL_HARD = None     # Hard samples model

def get_models():
    """Lazy load all models with caching to prevent memory leaks"""
    global _MODEL_2D, _MODEL_25D, _MODEL_GEN, _MODEL_HARD
    
    if _MODEL_2D is None or _MODEL_25D is None or _MODEL_GEN is None or _MODEL_HARD is None:
        BASE_DIR = os.path.dirname(os.path.abspath(__file__))
        
        # Original models - now in the same ai folder
        model_2d_path = os.path.join(BASE_DIR, "best2d.pt")
        model_25d_path = os.path.join(BASE_DIR, "best25d.pt")
        model_gen_path = os.path.join(BASE_DIR, "luna_25d_recall_push_best.pt")
        model_hard_path = os.path.join(BASE_DIR, "luna_hard_samples_best.pt")
        
        # Validate model files exist
        if not os.path.exists(model_2d_path):
            logger.warning(f"2D model not found at: {model_2d_path}")
            _MODEL_2D = None
        else:
            logger.info(f"✅ Found 2D model: {model_2d_path}")
            
        if not os.path.exists(model_25d_path):
            logger.warning(f"2.5D model not found at: {model_25d_path}")
            _MODEL_25D = None
        else:
            logger.info(f"✅ Found 2.5D model: {model_25d_path}")
            
        if not os.path.exists(model_gen_path):
            logger.warning(f"General model not found at: {model_gen_path}")
            _MODEL_GEN = None
        else:
            logger.info(f"✅ Found General model: {model_gen_path}")
            
        if not os.path.exists(model_hard_path):
            logger.warning(f"Hard samples model not found at: {model_hard_path}")
            _MODEL_HARD = None
        else:
            logger.info(f"✅ Found Hard samples model: {model_hard_path}")
        
        # Load only available models
        if _MODEL_2D is None and os.path.exists(model_2d_path):
            _MODEL_2D = YOLO(model_2d_path)
        if _MODEL_25D is None and os.path.exists(model_25d_path):
            _MODEL_25D = YOLO(model_25d_path)
        if _MODEL_GEN is None and os.path.exists(model_gen_path):
            _MODEL_GEN = YOLO(model_gen_path)
        if _MODEL_HARD is None and os.path.exists(model_hard_path):
            _MODEL_HARD = YOLO(model_hard_path)
        
        logger.info(f"Models loaded: 2D={_MODEL_2D is not None}, 2.5D={_MODEL_25D is not None}, Ensemble={_MODEL_GEN is not None and _MODEL_HARD is not None}")
    
    return _MODEL_2D, _MODEL_25D, _MODEL_GEN, _MODEL_HARD


def ensemble_predict(model_gen, model_hard, image, conf_threshold=0.15, iou_threshold=0.45):
    """
    Run ensemble prediction combining General and Hard models with NMS
    This matches your evaluation script logic
    """
    if model_gen is None or model_hard is None:
        return [], []
    
    try:
        # Predict with both models
        r_gen = model_gen.predict(image, imgsz=800, conf=conf_threshold, iou=iou_threshold, verbose=False)
        r_hard = model_hard.predict(image, imgsz=800, conf=conf_threshold, iou=iou_threshold, verbose=False)
        
        boxes = []
        scores = []
        
        # Collect boxes from both models
        for r in [r_gen, r_hard]:
            if r[0].boxes is not None and len(r[0].boxes) > 0:
                boxes.append(r[0].boxes.xyxy.cpu())
                scores.append(r[0].boxes.conf.cpu())
        
        if not boxes:
            return [], []
        
        # Merge predictions
        boxes = torch.cat(boxes, 0)
        scores = torch.cat(scores, 0)
        
        # Apply NMS to prevent duplicates between models
        keep = nms(boxes, scores, iou_threshold)
        
        return boxes[keep], scores[keep]
    except Exception as e:
        logger.error(f"Ensemble prediction error: {e}")
        return [], []


def clear_gpu_cache():
    """Clear GPU cache to prevent memory accumulation"""
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
        torch.cuda.synchronize()


def detect_nodules(image_path=None, image_pil=None):
    """
    Detect nodules using 2D, 2.5D, and Ensemble (General+Hard) models.
    Returns images and detailed JSON results for all models.
    2D: Green color boxes
    2.5D: Blue color boxes
    Ensemble: Pink color boxes (NEW - combines General + Hard models)
    """
    try:
        # 🔥 FIX: Properly handle input – if image_path is provided but image_pil is None, load from path
        if image_pil is not None:
            # image_pil should be a PIL Image object
            if not isinstance(image_pil, Image.Image):
                # If it's a string, treat as path
                if isinstance(image_pil, str):
                    image_path = image_pil
                    image_pil = None
                else:
                    # Try to convert to PIL Image
                    try:
                        image_pil = Image.open(io.BytesIO(image_pil))
                    except:
                        pass
        
        if image_path is not None and image_pil is None:
            if not os.path.exists(image_path):
                return None, None, None, None, f"Image file not found: {image_path}"
            image_pil = Image.open(image_path).convert("RGB")
        
        if image_pil is None:
            return None, None, None, None, "No image provided"
        
        # Ensure image_pil is a PIL Image
        if not isinstance(image_pil, Image.Image):
            return None, None, None, None, "Invalid image object"
        
        img_rgb = np.array(image_pil.convert("RGB"))
        img_bgr = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2BGR)
        h, w = img_bgr.shape[:2]
        
        # Validate image dimensions
        if h < 64 or w < 64:
            return None, None, None, None, f"Image too small: {w}x{h} (min 64x64)"
        if h > 4096 or w > 4096:
            return None, None, None, None, f"Image too large: {w}x{h} (max 4096x4096)"
        
        # Get cached models
        model_2d, model_25d, model_gen, model_hard = get_models()
        
        # Clear GPU cache before inference
        clear_gpu_cache()
        
        # ==================== 2D Model (Green) ====================
        detections_2d = []
        img_2d = img_bgr.copy()
        
        if model_2d is not None:
            try:
                results_2d = model_2d.predict(
                    source=img_bgr, 
                    imgsz=1024, 
                    conf=0.01, 
                    iou=0.20, 
                    verbose=False,
                    device='cpu' if not torch.cuda.is_available() else 0
                )
                
                for i, box in enumerate(results_2d[0].boxes):
                    try:
                        x1, y1, x2, y2 = map(int, box.xyxy[0])
                        conf = float(box.conf[0])
                        cls = int(box.cls[0]) if box.cls is not None else 0
                        
                        # Validate bounding box
                        x1, y1 = max(0, x1), max(0, y1)
                        x2, y2 = min(w, x2), min(h, y2)
                        
                        if x2 <= x1 or y2 <= y1:
                            continue
                        
                        cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
                        width, height = x2 - x1, y2 - y1
                        
                        detection = {
                            "id": i + 1,
                            "model": "2D",
                            "confidence": round(conf, 4),
                            "bbox": {"x1": x1, "y1": y1, "x2": x2, "y2": y2},
                            "center": {"x": cx, "y": cy},
                            "size": {"width": width, "height": height},
                            "class": cls,
                            "color": "green"
                        }
                        detections_2d.append(detection)
                        
                        # Draw green box
                        cv2.rectangle(img_2d, (x1, y1), (x2, y2), (0, 255, 0), 2)
                    except Exception as e:
                        logger.warning(f"Skipping invalid 2D detection: {e}")
                        continue
            except Exception as e:
                logger.error(f"2D model prediction failed: {e}")
        
        # ==================== 2.5D Model (Blue) ====================
        detections_25d = []
        img_25d = img_bgr.copy()
        
        if model_25d is not None:
            try:
                results_25d = model_25d.predict(
                    source=img_bgr, 
                    imgsz=1024, 
                    conf=0.01, 
                    iou=0.20, 
                    verbose=False,
                    device='cpu' if not torch.cuda.is_available() else 0
                )
                
                for i, box in enumerate(results_25d[0].boxes):
                    try:
                        x1, y1, x2, y2 = map(int, box.xyxy[0])
                        conf = float(box.conf[0])
                        cls = int(box.cls[0]) if box.cls is not None else 0
                        
                        x1, y1 = max(0, x1), max(0, y1)
                        x2, y2 = min(w, x2), min(h, y2)
                        
                        if x2 <= x1 or y2 <= y1:
                            continue
                        
                        cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
                        width, height = x2 - x1, y2 - y1
                        
                        detection = {
                            "id": i + 1,
                            "model": "2.5D",
                            "confidence": round(conf, 4),
                            "bbox": {"x1": x1, "y1": y1, "x2": x2, "y2": y2},
                            "center": {"x": cx, "y": cy},
                            "size": {"width": width, "height": height},
                            "class": cls,
                            "color": "blue"
                        }
                        detections_25d.append(detection)
                        
                        cv2.rectangle(img_25d, (x1, y1), (x2, y2), (255, 0, 0), 2)
                    except Exception as e:
                        logger.warning(f"Skipping invalid 2.5D detection: {e}")
                        continue
            except Exception as e:
                logger.error(f"2.5D model prediction failed: {e}")
        
        # ==================== Ensemble Model (Pink) ====================
        detections_ensemble = []
        img_ensemble = img_bgr.copy()
        
        if model_gen is not None and model_hard is not None:
            try:
                ensemble_boxes, ensemble_scores = ensemble_predict(
                    model_gen, model_hard, img_bgr, 
                    conf_threshold=0.15, iou_threshold=0.45
                )
                
                for i, (box, score) in enumerate(zip(ensemble_boxes, ensemble_scores)):
                    try:
                        x1, y1, x2, y2 = map(int, box[:4])
                        conf = float(score)
                        
                        x1, y1 = max(0, x1), max(0, y1)
                        x2, y2 = min(w, x2), min(h, y2)
                        
                        if x2 <= x1 or y2 <= y1:
                            continue
                        
                        cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
                        width, height = x2 - x1, y2 - y1
                        
                        detection = {
                            "id": i + 1,
                            "model": "Ensemble",
                            "confidence": round(conf, 4),
                            "bbox": {"x1": x1, "y1": y1, "x2": x2, "y2": y2},
                            "center": {"x": cx, "y": cy},
                            "size": {"width": width, "height": height},
                            "color": "pink",
                            "source_models": ["General", "Hard Samples"],
                            "ensemble_info": {
                                "models_used": ["General", "Hard Samples"],
                                "conf_threshold": 0.15,
                                "iou_threshold": 0.45,
                                "nms_applied": True
                            }
                        }
                        detections_ensemble.append(detection)
                        
                        cv2.rectangle(img_ensemble, (x1, y1), (x2, y2), (203, 192, 255), 2)
                    except Exception as e:
                        logger.warning(f"Skipping invalid ensemble detection: {e}")
                        continue
            except Exception as e:
                logger.error(f"Ensemble prediction failed: {e}")
        
        # Convert to RGB for display
        img_2d_rgb = cv2.cvtColor(img_2d, cv2.COLOR_BGR2RGB)
        img_25d_rgb = cv2.cvtColor(img_25d, cv2.COLOR_BGR2RGB)
        img_ensemble_rgb = cv2.cvtColor(img_ensemble, cv2.COLOR_BGR2RGB)
        
        # Build detailed report
        report = {
            "timestamp": datetime.now().isoformat(),
            "image_dimensions": {"width": w, "height": h},
            "models_available": {
                "2d": model_2d is not None,
                "25d": model_25d is not None,
                "ensemble": model_gen is not None and model_hard is not None
            },
            "summary": {
                "total_detections_2d": len(detections_2d),
                "total_detections_25d": len(detections_25d),
                "total_detections_ensemble": len(detections_ensemble),
                "max_confidence_2d": max([d["confidence"] for d in detections_2d], default=0),
                "max_confidence_25d": max([d["confidence"] for d in detections_25d], default=0),
                "max_confidence_ensemble": max([d["confidence"] for d in detections_ensemble], default=0)
            },
            "detections_2d": detections_2d,
            "detections_25d": detections_25d,
            "detections_ensemble": detections_ensemble,
            "ensemble_config": {
                "general_model": "LUNA_25D_RECALL_PUSH",
                "hard_model": "LUNA_Final_Step_Hard_Samples",
                "conf_threshold": 0.15,
                "iou_threshold": 0.45,
                "nms_applied": True,
                "weights_2d": 0.4,
                "weights_25d": 0.6
            },
            "clinical_notes": "GREEN boxes = 2D Model | BLUE boxes = 2.5D Model | PINK boxes = Ensemble Model (General + Hard)"
        }
        
        # Create summary text
        summary_text = f"""LUNG NODULE ANALYSIS REPORT
Generated: {report['timestamp']}

IMAGE INFO:
- Dimensions: {w} x {h} pixels

2D MODEL RESULTS (GREEN):
- Nodules detected: {len(detections_2d)}
- Max confidence: {report['summary']['max_confidence_2d']*100:.2f}%

2.5D MODEL RESULTS (BLUE):
- Nodules detected: {len(detections_25d)}
- Max confidence: {report['summary']['max_confidence_25d']*100:.2f}%

ENSEMBLE MODEL RESULTS (PINK) - General + Hard Samples:
- Nodules detected: {len(detections_ensemble)}
- Max confidence: {report['summary']['max_confidence_ensemble']*100:.2f}%
- Ensemble config: Conf threshold=0.15, IoU threshold=0.45

DETAILED COORDINATES:
"""
        for d in detections_2d:
            summary_text += f"\n2D Nodule #{d['id']}:\n"
            summary_text += f"  - Confidence: {d['confidence']*100:.2f}%\n"
            summary_text += f"  - Center: ({d['center']['x']}, {d['center']['y']})\n"
            summary_text += f"  - Size: {d['size']['width']} x {d['size']['height']} px\n"
        
        for d in detections_25d:
            summary_text += f"\n2.5D Nodule #{d['id']}:\n"
            summary_text += f"  - Confidence: {d['confidence']*100:.2f}%\n"
            summary_text += f"  - Center: ({d['center']['x']}, {d['center']['y']})\n"
            summary_text += f"  - Size: {d['size']['width']} x {d['size']['height']} px\n"
        
        for d in detections_ensemble:
            summary_text += f"\nEnsemble Nodule #{d['id']}:\n"
            summary_text += f"  - Confidence: {d['confidence']*100:.2f}%\n"
            summary_text += f"  - Center: ({d['center']['x']}, {d['center']['y']})\n"
            summary_text += f"  - Size: {d['size']['width']} x {d['size']['height']} px\n"
            summary_text += f"  - Models: General + Hard Samples (ensemble)\n"
        
        summary_text += f"\n{report['clinical_notes']}\n\n"
        summary_text += "⚠️ WARNING: This AI analysis is for diagnostic assistance only. Final clinical decisions must be made by qualified medical professionals."
        
        clear_gpu_cache()
        gc.collect()
        
        return img_2d_rgb, img_25d_rgb, img_ensemble_rgb, report, summary_text
        
    except Exception as e:
        logger.error(f"Detection failed: {e}")
        import traceback
        traceback.print_exc()
        return None, None, None, None, f"Detection error: {str(e)}"


def images_to_base64(img_2d, img_25d, img_ensemble):
    """Convert numpy images to base64 strings for API transmission."""
    try:
        results = {}
        
        if img_2d is not None:
            pil_2d = Image.fromarray(img_2d)
            buffer_2d = io.BytesIO()
            pil_2d.save(buffer_2d, format='PNG')
            results['2d'] = base64.b64encode(buffer_2d.getvalue()).decode()
        else:
            results['2d'] = ""
        
        if img_25d is not None:
            pil_25d = Image.fromarray(img_25d)
            buffer_25d = io.BytesIO()
            pil_25d.save(buffer_25d, format='PNG')
            results['25d'] = base64.b64encode(buffer_25d.getvalue()).decode()
        else:
            results['25d'] = ""
        
        if img_ensemble is not None:
            pil_ensemble = Image.fromarray(img_ensemble)
            buffer_ensemble = io.BytesIO()
            pil_ensemble.save(buffer_ensemble, format='PNG')
            results['ensemble'] = base64.b64encode(buffer_ensemble.getvalue()).decode()
        else:
            results['ensemble'] = ""
        
        return results.get('2d', ''), results.get('25d', ''), results.get('ensemble', '')
    except Exception as e:
        logger.error(f"Base64 conversion failed: {e}")
        return "", "", ""


def analyze_ct_scan(image_data, image_name="scan.png"):
    """
    Main function for API integration.
    Now returns results for 2D, 2.5D, and Ensemble models
    """
    try:
        if isinstance(image_data, bytes):
            image_pil = Image.open(io.BytesIO(image_data))
            img_2d, img_25d, img_ensemble, report, summary = detect_nodules(image_pil=image_pil)
        elif isinstance(image_data, str) and os.path.exists(image_data):
            img_2d, img_25d, img_ensemble, report, summary = detect_nodules(image_path=image_data)
        else:
            # Assume it's already a PIL Image or similar
            img_2d, img_25d, img_ensemble, report, summary = detect_nodules(image_pil=image_data)
        
        if img_2d is None and img_25d is None and img_ensemble is None:
            return {
                "success": False,
                "error": summary or "Detection failed",
                "result_2d_base64": "",
                "result_25d_base64": "",
                "result_ensemble_base64": "",
                "detection_report": {},
                "summary_text": summary or "Unknown error"
            }
        
        b64_2d, b64_25d, b64_ensemble = images_to_base64(img_2d, img_25d, img_ensemble)
        
        return {
            "success": True,
            "image_name": image_name,
            "result_2d_base64": b64_2d,
            "result_25d_base64": b64_25d,
            "result_ensemble_base64": b64_ensemble,
            "detection_report": report,
            "summary_text": summary
        }
    except Exception as e:
        logger.error(f"Analysis failed: {e}")
        import traceback
        traceback.print_exc()
        return {
            "success": False,
            "error": str(e),
            "result_2d_base64": "",
            "result_25d_base64": "",
            "result_ensemble_base64": "",
            "detection_report": {},
            "summary_text": f"Analysis error: {str(e)}"
        }


def main():
    """CLI entry point for API integration"""
    try:
        if len(sys.argv) >= 3:
            # API mode: read input JSON, write output JSON
            input_file = sys.argv[1]
            output_file = sys.argv[2]
            
            if not os.path.exists(input_file):
                error_result = {
                    "success": False,
                    "error": f"Input file not found: {input_file}"
                }
                with open(output_file, 'w') as f:
                    json.dump(error_result, f)
                sys.exit(1)
            
            with open(input_file, 'r') as f:
                config = json.load(f)
            
            image_path = config.get('image_path')
            output_dir = config.get('output_dir', '.')
            
            if not image_path:
                error_result = {
                    "success": False,
                    "error": "No image_path specified in config"
                }
                with open(output_file, 'w') as f:
                    json.dump(error_result, f)
                sys.exit(1)
            
            # Run detection
            result = analyze_ct_scan(image_path)
            
            # Ensure output directory exists
            os.makedirs(output_dir, exist_ok=True)
            
            # Write to output file
            with open(output_file, 'w') as f:
                json.dump(result, f)
            
            # Also print to stdout for logging
            print(json.dumps(result))
            
        else:
            # Test mode
            test_image = "test_ct.png"
            if os.path.exists(test_image):
                print("🚀 Running test with all models (2D, 2.5D, Ensemble)...")
                result = analyze_ct_scan(test_image)
                if result['success']:
                    print("\n" + "="*60)
                    print(result['summary_text'])
                    print("\n📊 JSON Report Summary:")
                    report = result['detection_report']
                    print(f"   2D: {report['summary']['total_detections_2d']} nodules")
                    print(f"   2.5D: {report['summary']['total_detections_25d']} nodules")
                    print(f"   Ensemble: {report['summary']['total_detections_ensemble']} nodules (PINK)")
                    print("="*60)
                    
                    # Save result images
                    if result['result_2d_base64']:
                        img_2d = Image.open(io.BytesIO(base64.b64decode(result['result_2d_base64'])))
                        img_2d.save("result_2d.png")
                        print("✅ Saved: result_2d.png (GREEN boxes)")
                    
                    if result['result_25d_base64']:
                        img_25d = Image.open(io.BytesIO(base64.b64decode(result['result_25d_base64'])))
                        img_25d.save("result_25d.png")
                        print("✅ Saved: result_25d.png (BLUE boxes)")
                    
                    if result['result_ensemble_base64']:
                        img_ensemble = Image.open(io.BytesIO(base64.b64decode(result['result_ensemble_base64'])))
                        img_ensemble.save("result_ensemble.png")
                        print("✅ Saved: result_ensemble.png (PINK boxes - Ensemble)")
                else:
                    print(f"❌ Test failed: {result.get('error', 'Unknown error')}")
            else:
                print(f"⚠️ No test image found at {test_image}")
                print("Usage: python app2.py <input.json> <output.json>")
                print("\nOr place a 'test_ct.png' in the same directory for testing.")
    except Exception as e:
        logger.error(f"Main execution failed: {e}")
        import traceback
        traceback.print_exc()
        error_result = {
            "success": False,
            "error": str(e)
        }
        try:
            with open(sys.argv[2], 'w') as f:
                json.dump(error_result, f)
        except:
            pass
        sys.exit(1)


if __name__ == "__main__":
    main()