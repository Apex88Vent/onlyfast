export type AssistDiscipline = 'dirt_oval' | 'pavement_oval' | 'road_course' | 'motorcycle' | 'rc';

export interface AssistFieldSchema {
  key: string;
  label: string;
  section: string;
  unit?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  activeWhen?: { key: string; value: string };
  legacy?: boolean;
}

export interface AssistClassSchema {
  name: string;
  description: string;
  category: AssistDiscipline;
  categories: AssistDiscipline[];
  schemaId?: string;
  fields: AssistFieldSchema[];
}
