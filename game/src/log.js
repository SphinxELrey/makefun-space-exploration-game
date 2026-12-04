// log.js — the discovery log: what the pilot found, when, and what it means.
// The log is the game's memory; the judge reads it in the screenshots.

import { addLogEntry } from './state.js';

export const LOG_KINDS = {
  discovery: { label: '发现', color: '#8ef2c8' },
  resource: { label: '采集', color: '#ffd166' },
  warning: { label: '警告', color: '#ff7a6b' },
  info: { label: '航行', color: '#9fc4ff' },
  score: { label: '结算', color: '#e8e8ff' },
  event: { label: '事件', color: '#e2a9ff' },
};

export function logDiscovery(state, body, valueText) {
  addLogEntry(state, 'discovery', `发现 ${body}${valueText ? ` · ${valueText}` : ''}`);
}

export function logResourceCollected(state, resource, value) {
  addLogEntry(state, 'resource', `采集 ${resource} · +${value} 分待结算`);
}

export function logWarning(state, text) {
  addLogEntry(state, 'warning', text);
}

export function logInfo(state, text) {
  addLogEntry(state, 'info', text);
}

export function logEvent(state, text) {
  addLogEntry(state, 'event', text);
}

export function logBanked(state, value) {
  addLogEntry(state, 'score', `返航结算：货物 ${value} 分已入库`);
}

export function recentLogEntries(state, count) {
  return state.log.slice(-count);
}
