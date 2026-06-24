// src/utils/tensorflowSetup.js
import * as tf from '@tensorflow/tfjs';
import '@tensorflow/tfjs-backend-cpu';
import '@tensorflow/tfjs-backend-webgl';

export const setupTensorFlow = async () => {
  try {
    // Try to use WebGL first (faster)
    await tf.setBackend('webgl');
    console.log('✅ TensorFlow.js using WebGL backend');
  } catch (e) {
    try {
      // Fallback to CPU
      await tf.setBackend('cpu');
      console.log('✅ TensorFlow.js using CPU backend');
    } catch (err) {
      console.error('❌ Failed to initialize TensorFlow.js:', err);
    }
  }
  
  // Warmup
  try {
    const warmupTensor = tf.zeros([1, 224, 224, 3]);
    warmupTensor.dispose();
  } catch (e) {
    console.warn('TensorFlow warmup failed:', e);
  }
  
  return tf.getBackend();
};