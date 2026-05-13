# src/agents/prioritizer.py
import sys
import os
from datetime import datetime

sys.path.append(os.path.join(os.path.dirname(__file__), "..", ".."))
from src.database.supabase_client import SupabaseClient

class PrioritizerAgent:
    def __init__(self):
        self.db = SupabaseClient()
    
    def prioritize(self, classification):
        # Get raw alert data
        alert_json = classification.get('raw_alert', {})
        
        # Extract key data
        event_data = alert_json.get('data', {}).get('win', {}).get('eventdata', {})
        image = event_data.get('image', '').lower()
        parent = event_data.get('parentImage', '').lower()
        cmd = event_data.get('commandLine', '').lower()
        parent_cmd = event_data.get('parentCommandLine', '').lower()
        cwd = event_data.get('currentDirectory', '').lower()
        target = event_data.get('targetFilename', '').lower()
        
        alert_id = classification.get('alert_id')
        
        print(f"\nPrioritizing Alert {alert_id[:8] if alert_id else 'unknown'}:")
        print(f"   Image: {image.split('\\')[-1] if image else 'None'}")
        print(f"   Parent: {parent.split('\\')[-1] if parent else 'None'}")
        
        score = 2  
        indicators = []
        
        # Systeminfo with abnormal parent (T1082) ===
        if 'systeminfo.exe' in image:
            score += 2
            indicators.append("Systeminfo execution")
            
            if 'powershell' in parent or ('cmd' not in parent and parent):
                score += 1
                indicators.append("Abnormal parent process")
        
        # Chained discovery commands ===
        if '&' in cmd or '&&' in cmd:
            if any(x in cmd for x in ['systeminfo', 'whoami', 'netstat', 'ipconfig', 'reg query']):
                score += 1
                indicators.append("Chained discovery commands")
        
        # Running from Temp folder ===
        if '\\temp\\' in cwd or '\\temp\\' in image or '\\temp\\' in target:
            score += 1
            indicators.append("Temp folder activity")
        
        # PowerShell dropping scripts in Temp (T1055) ===
        if 'powershell.exe' in image and '\\temp\\' in target and target.endswith('.ps1'):
            score += 2
            indicators.append("PowerShell dropping script in Temp")
        
        # Registry modifications (T1112) ===
        if 'reg.exe' in image or 'reg' in cmd:
            if 'add' in cmd or 'delete' in cmd or 'modify' in cmd:
                score += 1
                indicators.append("Registry modification")
        
        # Network discovery (T1049) ===
        if any(x in image for x in ['netstat.exe', 'nbtstat.exe', 'arp.exe']):
            score += 2
            indicators.append("Network discovery")
        
        # Account discovery (T1087) ===
        if any(x in image for x in ['whoami.exe', 'net.exe', 'net1.exe']):
            if 'user' in cmd or 'group' in cmd or 'whoami' in cmd:
                score += 1
                indicators.append("Account discovery")
        
        # === PATTERN 8: Suspicious parent-child relationships ===
        office_apps = ['winword.exe', 'excel.exe', 'powerpnt.exe', 'outlook.exe']
        if any(app in parent for app in office_apps):
            if 'cmd.exe' in image or 'powershell.exe' in image:
                score += 2
                indicators.append("Office app spawning shell")
        
        score = min(score, 5)
        
        labels = {
            5: 'CRITICAL',
            4: 'HIGH',
            3: 'MEDIUM',
            2: 'LOW',
            1: 'INFO'
        }
        label = labels[score]
        
        result = {
            'score': score,
            'label': label
        }
        
        if indicators:
            print(f" Indicators: {', '.join(indicators)}")
        print(f"   Priority: {label} ({score}/5)")
        
        if alert_id:
            self.db.update_prioritization(alert_id, result)
            print(f"   Saved to DB")
        
        return result