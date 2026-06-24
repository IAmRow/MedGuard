import tensorflow as tf
import keras
import os

model_path = os.path.join("..", "backend", "6models", "3D", "3D-CNN", "stage2_final_fixed.keras")
print("Loading model from:", os.path.abspath(model_path))
try:
    model = keras.models.load_model(model_path)
    print("Model loaded successfully!")
    model.summary()
    print("Inputs:", model.inputs)
    print("Outputs:", model.outputs)
except Exception as e:
    print("Error loading model:", e)
