# src/agents/classifier.py
import joblib
import pickle
import os
from datetime import datetime
import sys
sys.path.append(os.path.join(os.path.dirname(__file__), "..", ".."))
from src.database.supabase_client import SupabaseClient

class AlertClassifier:
    def __init__(self):
        current_dir = os.path.dirname(os.path.abspath(__file__))
        base_dir = os.path.dirname(os.path.dirname(current_dir))  
        models_dir = os.path.join(base_dir, "models")

        model_path = os.path.join(models_dir, "alert_classifier_model.pkl")
        vectorizer_path = os.path.join(models_dir, "tfidf_vectorizer.pkl")
        metadata_path = os.path.join(models_dir, "model_metadata.pkl")
        
        print(f"Loading model from: {model_path}")
        
        self.model = joblib.load(model_path)
        self.vectorizer = joblib.load(vectorizer_path)
        
        with open(metadata_path, 'rb') as f:
            self.metadata = pickle.load(f)
        
        self.db = SupabaseClient()
        
        print("Model loaded successfully")
        
    def preprocess_alert(self, alert_data):
        parts = []
        for field in self.metadata.get('text_fields', []):
            value = alert_data
            for key in field.split('.'):
                if isinstance(value, dict) and key in value:
                    value = value[key]
                else:
                    value = None
                    break
            
            if value and str(value).strip():
                parts.append(str(value).strip())
        
        return " ".join(parts)
    
    def classify(self, alert_json, alert_id=None):
        text = self.preprocess_alert(alert_json)
        
        if not text.strip():
            result = {
                "alert_id": alert_id,  
                "error": "No text features found in alert",
                "probability": 0.0,
                "is_true_positive": False,
                "escalate": False
            }
        else:
            text_vector = self.vectorizer.transform([text])
            probability = self.model.predict_proba(text_vector)[0][1]
            
            threshold = self.metadata.get('threshold', 0.60)
            is_true_positive = probability >= threshold
            escalate = probability >= threshold
            
            # Get additional fields for prioritization
            rule_desc = alert_json.get('rule', {}).get('description')
            event_id = alert_json.get('data', {}).get('win', {}).get('system', {}).get('eventID')
            mitre_tactics = alert_json.get('rule', {}).get('mitre', {}).get('tactic', [])
            
            result = {
                "alert_id": alert_id, 
                "text_preview": text[:200] + "..." if len(text) > 200 else text,
                "probability": float(probability),
                "is_true_positive": bool(is_true_positive),
                "escalate": bool(escalate),
                "threshold_used": threshold,
                "confidence": "high" if probability > 0.80 else "medium" if probability > 0.60 else "low",
                "rule_description": rule_desc,  
                "event_id": int(event_id) if event_id else None,  
                "mitre_tactics": mitre_tactics,
                "raw_alert": alert_json  # ← ADD THIS LINE
            }
        
        if alert_id:
            self.db.update_classification(alert_id, result)
            print(f"Updated database for alert {alert_id[:8]} | {result['is_true_positive']} | {result['probability']:.2f}")
        
        return result