# src/database/supabase_client.py
from supabase import create_client
import os
from datetime import datetime

class SupabaseClient:
    def __init__(self):
        self.url = os.getenv("SUPABASE_URL")
        self.key = os.getenv("SUPABASE_KEY")

        if not self.url or not self.key:
            raise ValueError("SUPABASE_URL and SUPABASE_KEY must be set")

        self.client = create_client(self.url, self.key)
        print("Connected to Supabase")

    def insert_alert(self, alert_data):
        """Step 1: Insert base alert (from fetcher)"""
        try:
            data = {
                'alert_id':        alert_data.get('_id'),
                'timestamp':       alert_data['_source'].get('@timestamp'),
                'agent_name':      alert_data['_source'].get('agent', {}).get('name'),
                'agent_ip':        alert_data['_source'].get('agent', {}).get('ip'),
                'rule_id':         alert_data['_source'].get('rule', {}).get('id'),
                'rule_level':      alert_data['_source'].get('rule', {}).get('level'),
                'rule_description':alert_data['_source'].get('rule', {}).get('description'),
                'event_context':   self.get_event_context(alert_data),
                'raw_alert':       alert_data['_source']
            }

            result = self.client.table('alerts').insert(data).execute()
            print(f"Alert {data['alert_id'][:8]} inserted")
            return result

        except Exception as e:
            print(f"Insert error: {e}")
            return None

    def update_classification(self, alert_id, classification):
        """Step 2: Update with classification results (from classifier)"""
        try:
            data = {
                'probability':      classification['probability'],
                'is_true_positive': classification['is_true_positive'],
                'escalate':         classification['escalate'],
                'confidence':       classification['confidence'],
                'classified_at':    datetime.now().isoformat()
            }

            result = self.client.table('alerts').update(data).eq('alert_id', alert_id).execute()
            print(f"Alert {alert_id[:8]} classified")
            return result

        except Exception as e:
            print(f"Update error: {e}")
            return None

    def update_prioritization(self, alert_id, priority):
        """Step 3: Update with prioritization results (from prioritizer)"""
        try:
            data = {
                'priority_level':  priority['label'],
                'priority_score':  priority['score'],
                'prioritized_at':  datetime.now().isoformat()
            }

            result = self.client.table('alerts').update(data).eq('alert_id', alert_id).execute()
            print(f"Alert {alert_id[:8]} prioritized: {priority['label']} ({priority['score']}/5)")
            return result

        except Exception as e:
            print(f"Priority update error: {e}")
            return None

    def update_report(self, alert_id, report_text):
        """Step 4: Update with LLM-generated incident report (from llm_reporter)"""
        try:
            data = {
                'llm_report':           report_text,
                'report_generated_at':  datetime.now().isoformat()
            }

            result = self.client.table('alerts').update(data).eq('alert_id', alert_id).execute()
            print(f"Alert {alert_id[:8]} report saved")
            return result

        except Exception as e:
            print(f"Report update error: {e}")
            return None

    def get_event_context(self, alert):
        """Generate a short context string for any event type"""
        try:
            event_data  = alert['_source'].get('data', {}).get('win', {}).get('eventdata', {})
            system_data = alert['_source'].get('data', {}).get('win', {}).get('system', {})
            event_id    = system_data.get('eventID', 'unknown')

            if event_id == '1':
                return f"Process: {event_data.get('commandLine', '')[:100]}"
            elif event_id == '11':
                return f"File: {event_data.get('targetFilename', '')}"
            elif event_id == '13':
                return f"Registry: {event_data.get('targetObject', '')}"
            elif event_id == '22':
                return f"DNS: {event_data.get('queryName', '')}"
            else:
                return f"Event {event_id}: {alert['_source'].get('rule', {}).get('description', '')[:100]}"
        except:
            return "Unknown event"

    def get_recent_alerts(self, limit=100):
        """Get alerts for dashboard"""
        try:
            result = self.client.table('alerts')\
                .select('*')\
                .order('timestamp', desc=True)\
                .limit(limit)\
                .execute()
            return result.data
        except Exception as e:
            print(f"Query error: {e}")
            return []