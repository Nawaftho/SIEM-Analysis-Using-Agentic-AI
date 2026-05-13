# src/agents/llm_reporter.py
import os
import sys
from datetime import datetime
from openai import OpenAI

sys.path.append(os.path.join(os.path.dirname(__file__), "..", ".."))
from src.database.supabase_client import SupabaseClient


class LLMReporter:
    def __init__(self):
        self.client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
        self.db = SupabaseClient()
        self.model = "gpt-4o-mini"
        print("LLM Reporter initialized (gpt-4o-mini)")

    def _build_prompt(self, classification: dict, prioritization: dict) -> str:
        raw_alert   = classification.get("raw_alert", {})
        rule        = raw_alert.get("rule", {})
        agent       = raw_alert.get("agent", {})
        event_data  = raw_alert.get("data", {}).get("win", {}).get("eventdata", {})
        system_data = raw_alert.get("data", {}).get("win", {}).get("system", {})

        return f"""
ALERT METADATA
==============
Agent Name      : {agent.get('name', 'N/A')}
Agent IP        : {agent.get('ip', 'N/A')}
Timestamp       : {raw_alert.get('@timestamp', 'N/A')}
Rule ID         : {rule.get('id', 'N/A')}
Rule Level      : {rule.get('level', 'N/A')}
Rule Description: {rule.get('description', 'N/A')}
MITRE Tactics   : {', '.join(classification.get('mitre_tactics', [])) or 'N/A'}

ML CLASSIFICATION
=================
Probability     : {classification.get('probability', 0):.2%}
Confidence      : {classification.get('confidence', 'N/A').upper()}
True Positive   : {classification.get('is_true_positive', False)}

PRIORITY ASSESSMENT
===================
Priority Label  : {prioritization.get('label', 'N/A')}
Priority Score  : {prioritization.get('score', 0)}/5

RAW EVENT DATA
==============
Event ID        : {system_data.get('eventID', 'N/A')}
Process Image   : {event_data.get('image', 'N/A')}
Parent Image    : {event_data.get('parentImage', 'N/A')}
Command Line    : {event_data.get('commandLine', 'N/A')}
Parent CmdLine  : {event_data.get('parentCommandLine', 'N/A')}
Working Dir     : {event_data.get('currentDirectory', 'N/A')}
Target File     : {event_data.get('targetFilename', 'N/A')}
User            : {event_data.get('user', system_data.get('securityUserID', 'N/A'))}
""".strip()

    def generate_report(self, classification: dict, prioritization: dict) -> str:
        alert_id    = classification.get("alert_id", "unknown")
        priority    = prioritization.get("label", "UNKNOWN")
        probability = classification.get("probability", 0)

        system_prompt = """You are a Senior SOC Analyst writing a professional incident report.

Internal guidance (do NOT mention this in your output):
- The environment you are analyzing may not be a live production system.
- Stay measured and proportionate in your language and recommendations.
- Do not use words like: simulated, lab, test environment, training, graduation, project, demo, or any similar terms.
- Write every section as if this is a real incident being reviewed by a real security team.

Write the report using EXACTLY these five sections:

## Incident Summary
One short paragraph — what happened in plain language.

## Technical Analysis
Process behaviour, parent-child chain, MITRE tactic context, and why the ML model flagged it.

## Severity Justification
Why this specific priority level was assigned. Reference the specific indicators.

## Recommended Actions
3 to 5 numbered, practical steps a SOC analyst should take next.

## Analyst Notes
Any false-positive considerations or additional observations worth noting."""

        user_message = f"Write an incident report for this alert.\n\n{self._build_prompt(classification, prioritization)}"

        try:
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user",   "content": user_message}
                ],
                max_tokens=900,
                temperature=0.3
            )

            report_body = response.choices[0].message.content

            header = (
                f"INCIDENT REPORT\n"
                f"===============\n"
                f"Alert ID  : {alert_id}\n"
                f"Priority  : {priority}\n"
                f"ML Prob   : {probability:.2%}\n"
                f"Generated : {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n"
                f"Model     : {self.model}\n"
                f"{'=' * 40}\n\n"
            )

            return header + report_body

        except Exception as e:
            print(f"LLM generation error: {e}")
            return f"Report generation failed: {e}"

    def report(self, classification: dict, prioritization: dict) -> dict:
        # Only generate for true positives
        if not classification.get("is_true_positive"):
            return {"generated": False}

        alert_id = classification.get("alert_id")
        priority = prioritization.get("label", "?")
        prob     = classification.get("probability", 0)

        print(f"\n  Generating LLM report for alert {alert_id[:8] if alert_id else '?'}...")

        report_text = self.generate_report(classification, prioritization)

        if alert_id:
            self.db.update_report(alert_id, report_text)
            print(f"  Report saved | {priority} | {prob:.2%}")

        # Short preview in terminal
        preview = report_text.split("\n")[:12]
        print("\n  --- REPORT PREVIEW ---")
        for line in preview:
            print(f"  {line}")
        print("  [...]\n")

        return {
            "alert_id"  : alert_id,
            "report"    : report_text,
            "generated" : True
        }