import axios from 'axios';
import { API_URL } from '../constants/theme';

const api = axios.create({
  baseURL: API_URL,
  timeout: 10000,
});

// Auth Services
export const login = async (username, password, role = 'doctor') => {
  const response = await api.post('/auth/login', { username, password, role });
  return response.data;
};

// Patient Services
export const getPatients = async (params = {}) => {
  const response = await api.get('/patients', { 
    params: { includePending: 'true', ...params } 
  });
  return response.data.patients || response.data || [];
};

export const searchPatients = async (query, type = 'all') => {
  const response = await api.get('/patients/search', { 
    params: { q: query, type, includePending: 'true' } 
  });
  return response.data.results || [];
};

export const getPatient = async (id) => {
  const response = await api.get(`/patients/${id}`);
  return response.data;
};

export const createPatient = async (patientData) => {
  const response = await api.post('/patients', patientData);
  return response.data;
};

export const updatePatient = async (id, updates) => {
  const response = await api.put(`/patients/${id}`, updates);
  return response.data;
};

export const deletePatient = async (id) => {
  const response = await api.delete(`/patients/${id}`);
  return response.data;
};

// File Services
export const uploadFile = async (patientId, file) => {
  const formData = new FormData();
  formData.append('ct_scan', {
    uri: file.uri,
    name: file.name || `scan_${Date.now()}.png`,
    type: file.type || 'image/png',
  });

  const response = await api.post(`/patients/${patientId}/upload`, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
};

// AI Services
export const runAIAnalysis = async (patientId) => {
  const response = await api.post(`/ai/analyze/${patientId}`);
  return response.data;
};

export const getAIResults = async (patientId) => {
  const response = await api.get(`/ai/results/${patientId}`);
  return response.data;
};

// Reservation Services
export const getReservations = async (params = {}) => {
  const response = await api.get('/reservations', { params });
  return response.data.reservations || response.data || [];
};

export const updateReservationStatus = async (id, status) => {
  const response = await api.put(`/reservations/${id}`, { status });
  return response.data;
};

export default {
  login,
  getPatients,
  searchPatients,
  getPatient,
  createPatient,
  updatePatient,
  deletePatient,
  uploadFile,
  runAIAnalysis,
  getAIResults,
  getReservations,
  updateReservationStatus,
  defaults: api.defaults,
};
