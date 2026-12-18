export interface ProjectHighlight {
  label: string;
  value: string;
}

export interface ProjectCaseStudy {
  problem: string;
  motivation?: string;
  contribution: string;
  architecture?: string[];
  decisions?: string[];
  challenges?: Array<{
    challenge: string;
    resolution: string;
  }>;
  technicalInterest?: string;
}

export interface Project {
  id: string;
  title: string;
  subtitle: string;
  category: 'ai' | 'web3' | 'fullstack' | 'frontend' | 'app';
  categoryLabel: string;
  badge: string;
  status: 'Active Development' | 'Prototype' | 'Production' | 'In Development';
  featured?: boolean;
  summary: string;
  url: string;
  repoLabel?: string;
  liveUrl?: string;
  liveLabel?: string;
  metrics: ProjectHighlight[];
  tech: string[];
  features: string[];
  caseStudy: ProjectCaseStudy;
  codeSnippet: string;
  mockupImg: string;
  mockupCaption?: string;
}

export interface ExperienceItem {
  id: string;
  role: string;
  company: string;
  period: string;
  employmentType: string;
  summary: string;
  contributions: string[];
  technologies: string[];
}

export interface Service {
  id: string;
  number: string;
  title: string;
  description: string;
  tags: string[];
  serviceType: string;
}

export interface SkillCategory {
  title: string;
  subtitle: string;
  skills: string[];
}
