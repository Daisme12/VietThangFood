export interface GuideActionLink {
  label: string;
  to: string;
}

export interface GuideStep {
  title: string;
  description: string;
  subSteps?: string[];
  note?: string;
}

export interface GuideCallout {
  type: 'info' | 'tip' | 'warning';
  title: string;
  content: string;
}

export interface GuideTopic {
  id: string;
  title: string;
  summary: string;
  tags: string[];
  quickLinks?: GuideActionLink[];
  flowChain?: string[];
  visualExample?: 'date-recall-slips';
  steps: GuideStep[];
  callouts?: GuideCallout[];
}

export interface GuideCategory {
  id: string;
  title: string;
  shortTitle: string;
  badge: string;
  description: string;
  topics: GuideTopic[];
}
