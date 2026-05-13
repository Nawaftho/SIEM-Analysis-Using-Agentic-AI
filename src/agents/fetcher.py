# src/agents/fetcher.py
import requests
from requests.auth import HTTPBasicAuth
import warnings
import time
import os
from dotenv import load_dotenv
load_dotenv()
import sys
import os
sys.path.append(os.path.join(os.path.dirname(__file__), "..", ".."))
from src.database.supabase_client import SupabaseClient
warnings.filterwarnings('ignore')

class FetcherAgent:
    def __init__(self):
        self.url = "https://192.168.100.64:9200/wazuh-alerts-4.x-*/_search"
        self.username = "admin"
        self.password = "admin"
        self.initialized = False
        self.db = SupabaseClient()  
    
    def fetch_new(self):    
        if not self.initialized:
            print("waiting for NEW alerts...")
            self.initialized = True
            query = {
                "size": 1,
                "sort": [{"@timestamp": {"order": "desc"}}]
            }
            
            response = requests.post(
                self.url,
                auth=HTTPBasicAuth(self.username, self.password),
                json=query,
                verify=False,
                timeout=5
            )
            
            if response.status_code == 200:
                alerts = response.json()['hits']['hits']
                if alerts:
                    self.last_timestamp = alerts[0]['_source']['@timestamp']
                    print(f"Baseline timestamp: {self.last_timestamp}")
            return []
        
        query = {
            "size": 50,
            "sort": [{"@timestamp": {"order": "asc"}}],
            "query": {
                "range": {
                    "@timestamp": {
                        "gt": self.last_timestamp  
                    }
                }
            }
        }
        
        try:
            response = requests.post(
                self.url,
                auth=HTTPBasicAuth(self.username, self.password),
                json=query,
                verify=False,
                timeout=5
            )
            
            if response.status_code == 200:
                alerts = response.json()['hits']['hits']
                
                if alerts:
                    self.last_timestamp = alerts[-1]['_source']['@timestamp']
                    print(f"Inserting {len(alerts)} new alerts to database...")
                    for alert in alerts:
                        self.db.insert_alert(alert)
                    
                    return alerts

            
            
        except Exception as e:
            print(f"Fetch error: {e}")
        
        return []
    
    def fetch_once(self):
        query = {
            "size": 10,
            "sort": [{"@timestamp": {"order": "desc"}}]
        }
        
        try:
            response = requests.post(
                self.url,
                auth=HTTPBasicAuth(self.username, self.password),
                json=query,
                verify=False,
                timeout=5
            )
            
            if response.status_code == 200:
                alerts = response.json()['hits']['hits']
                print(f"Fetched {len(alerts)} alerts")
                
                # Insert to database
                for alert in alerts:
                    self.db.insert_alert(alert)
                
                return alerts
        except Exception as e:
            print(f"Fetch error: {e}")
        
        return []

# Test if running directly
if __name__ == "__main__":
    fetcher = FetcherAgent()
    alerts = fetcher.fetch_once()
    print(f"Done. Inserted {len(alerts)} alerts to Supabase")