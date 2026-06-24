from ultralytics import YOLO
import os

def convert_to_tfjs():
    """Convert YOLO models to TensorFlow.js format for browser inference"""
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
    
    # Convert 2D model
    print("Converting 2D model to TF.js...")
    model_2d = YOLO(os.path.join(BASE_DIR, "best2d.pt"))
    model_2d.export(format="tfjs", imgsz=640)
    
    # Convert 2.5D model
    print("Converting 2.5D model to TF.js...")
    model_25d = YOLO(os.path.join(BASE_DIR, "best25d.pt"))
    model_25d.export(format="tfjs", imgsz=640)
    
    print("Models converted successfully!")
    print("Files created: best2d_web_model/ and best25d_web_model/")

if __name__ == "__main__":
    convert_to_tfjs()