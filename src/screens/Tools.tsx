import React from 'react';
import Journal from './Journal';
import Breathing from './Breathing';
import PRZone from './PRZone';
export type Tool = 'journal' | 'breathing' | 'records';
/** One place that can open any of the wellbeing / records screens, so Home, Progress and Profile all reach the same screens. */
export default function ToolsHost({ tool, onClose }: { tool: Tool | null; onClose: () => void }) {
  return (<><Journal visible={tool === 'journal'} onClose={onClose} /><Breathing visible={tool === 'breathing'} onClose={onClose} /><PRZone visible={tool === 'records'} onClose={onClose} /></>);
}
