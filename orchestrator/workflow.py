# orchestrator/workflow.py
import sys
import os
import time
from langgraph.graph import StateGraph, END

sys.path.append(os.path.join(os.path.dirname(__file__), "..", "src", "agents"))
from fetcher import FetcherAgent
from classifier import AlertClassifier
from prioritizer import PrioritizerAgent
from llm_reporter import LLMReporter

fetcher     = FetcherAgent()
classifier  = AlertClassifier()
prioritizer = PrioritizerAgent()
reporter    = LLMReporter()

state = {"alerts": [], "classification": {}, "prioritization": {}}

def fetch(state):
    state["alerts"] = fetcher.fetch_new()
    return state

def classify(state):
    if state["alerts"]:
        alert    = state["alerts"].pop(0)
        alert_id = alert.get('_id')
        result   = classifier.classify(alert['_source'], alert_id)
        state["classification"] = result

        if result['is_true_positive']:
            print(f"ESCALATE | Prob: {result['probability']:.2f}")
        else:
            print(f"IGNORE   | Prob: {result['probability']:.2f}")

    return state

def prioritize(state):
    if state["classification"] and state["classification"].get('is_true_positive'):
        priority = prioritizer.prioritize(state["classification"])
        state["prioritization"] = priority
        print(f"Priority : {priority['label']} ({priority['score']}/5)")
    else:
        state["prioritization"] = {}

    return state

def report(state):
    # Only runs for true positives (reporter has an internal guard too)
    if state["prioritization"] and state["classification"].get('is_true_positive'):
        reporter.report(state["classification"], state["prioritization"])

    # Reset for next alert in the loop
    state["classification"] = {}
    state["prioritization"] = {}
    return state

def router(state):
    if state["alerts"]:
        return "classify"
    else:
        return END

# Build graph
builder = StateGraph(dict)
builder.add_node("fetch",      fetch)
builder.add_node("classify",   classify)
builder.add_node("prioritize", prioritize)
builder.add_node("report",     report)

builder.set_entry_point("fetch")
builder.add_edge("fetch",      "classify")
builder.add_edge("classify",   "prioritize")
builder.add_edge("prioritize", "report")
builder.add_conditional_edges("report", router, {
    "classify": "classify",
    END: END
})
workflow = builder.compile()

import warnings
warnings.filterwarnings('ignore')

print("SIEM Orchestrator Started")
print("Flow: Fetch → Classify → Prioritize → Report → End\n")

while True:
    try:
        workflow.invoke(
            {"alerts": [], "classification": {}, "prioritization": {}},
            {"recursion_limit": 5000}
        )
        time.sleep(2)
    except KeyboardInterrupt:
        print("\nStopped")
        break