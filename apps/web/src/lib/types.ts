export type CourseColor = "green" | "blue" | "rose" | "gold";
export type Course = {
  id: string;
  code: string;
  name: string;
  term: string;
  description: string;
  color: CourseColor;
  enrolment_token: string;
  created_at: string;
  document_count: number;
  review_count: number;
};
export type CourseEnrolment = {
  id: string;
  student_id: string;
  name: string;
  email: string;
  enrolled_at: string;
};
export type CourseInput = Pick<
  Course,
  "code" | "name" | "term" | "description" | "color"
>;
// PATCH /instructor/courses/{id}: fields left out stay as they are. Returns a Course.
export type CourseUpdate = Partial<CourseInput>;
// GET /instructor/courses/{id}/history returns ClassInsightWeek[] in week order.
export type DocumentRun = {
  id: string;
  document_id: string;
  filename: string;
  created_at: string;
  revision: number;
  status: "processing" | "extracted" | "needs_review" | "failed";
  metadata: {
    title: string;
    kind: string;
    week: number | null;
  };
  size_bytes: number;
  // Pages or units read from the file; null until it has been read.
  unit_count?: number | null;
  error: string | null;
  duplicate?: boolean;
};
export type DocumentDetail = {
  run: DocumentRun;
  extraction: null | {
    warnings: string[];
    units: {
      id: string;
      text: string;
      locator: Record<string, string | number>;
      warnings: string[];
    }[];
  };
};

export type StudentQuestion = {
  id: string;
  concept: string;
  type: "mcq" | "mrq";
  prompt: string;
  options: string[];
};
export type Question = StudentQuestion & {
  correct_indices: number[];
  explanation: string;
  source_ids: string[];
  generation_origin?: "current" | "reinforcement";
  reinforcement_weeks?: number[];
  edited?: boolean;
};
export type QuestionSetSummary = {
  id: string;
  week: number;
  difficulty: "easy" | "medium" | "hard";
  format: "mixed" | "mcq" | "mrq";
  status: "draft" | "published" | "closed";
  question_count: number;
  created_at: string;
  // Null on sets published before these were recorded, and on drafts.
  published_at?: string | null;
  closed_at?: string | null;
};
export type OptionAnalysis = {
  question_id: string;
  option_index: number;
  is_correct: boolean;
  statement: string | null;
  reasoning: string | null;
  why_wrong: string | null;
  applies_when: "selected" | "left_out";
  proposed_statement: string | null;
  proposed_reasoning: string | null;
  slide_verdict: "says_wrong" | "implies_wrong" | "not_covered" | "supports" | "not_checked";
  writer_quote: { quote: string; source_id: string; location: string | null } | null;
  check_detail: {
    quote?: string | null;
    source_id?: string | null;
    location?: string | null;
    verified?: boolean;
  } | null;
  review_status: "proposed" | "edited" | "rejected";
  reviewed_at: string | null;
  // Computed by the API: the quote to show, and whether the option went through the slide check.
  source: { quote: string; location: string | null } | null;
  source_checked: boolean;
};
export type QuestionSet = Omit<QuestionSetSummary, "question_count"> & {
  questions: Question[];
  // Keyed by question id.
  analysis: Record<string, OptionAnalysis[]>;
  // How many questions didn't pass the checks.
  blocked_count: number;
  source_count: number;
  response_count: number;
  share_token: string | null;
  // The focus the instructor gave when drafting ("" when none, or on older sets).
  instructions?: string;
  // The weeks of earlier class reports a reinforcement draft revisits.
  reinforcement_sources?: { week: number; card_titles?: string[] }[];
  sources: {
    id: string;
    filename: string;
    text: string;
    references: { unit_id: string; locator: Record<string, string | number> }[];
  }[];
};
export type ReinforcementWeek = {
  week: number;
  generated_at: string;
  card_count: number;
};
export type StudentCheckpointState = "open" | "already_submitted" | "closed" | "not_enrolled";
// GET /student/question-sets/{token}. Unknown links and drafts are a 404.
export type StudentQuestionSet = {
  state?: StudentCheckpointState;
  week: number;
  course_code: string;
  course_name?: string;
  // Left out when the student is not enrolled.
  course_id?: string;
  // The checkpoint's own id, for "Your answers". Left out when the student is not enrolled.
  question_set_id?: string;
  already_submitted: boolean;
  // Null when the checkpoint closed before the student answered.
  submitted_at?: string | null;
  // Only when state is "closed".
  closed_at?: string | null;
  has_review?: boolean;
  // Empty unless state is "open".
  questions: StudentQuestion[];
};
// GET /student/enrolments/{token}: the join preview. POST to the same path joins.
export type StudentEnrolmentPreview = {
  course: {
    id: string;
    code: string;
    name: string;
    term: string;
    description: string;
    color: CourseColor;
    instructors: string[];
  };
  already_enrolled: boolean;
};

export type Student = {
  student_id: string;
  name: string;
  email: string;
};

export type Instructor = {
  name: string;
  email: string;
};
export type StudentCourse = {
  id: string;
  code: string;
  name: string;
  term: string;
  description: string;
  color: CourseColor;
  enrolled_at: string;
};
export type StudentUpNext = {
  id: string;
  course_id: string;
  course_code: string;
  course_name: string;
  course_color: CourseColor;
  week: number;
  share_token: string;
  question_count: number;
  created_at: string;
  published_at: string | null;
};
export type StudentRecentReview = {
  course_id: string;
  course_code: string;
  course_name: string;
  course_color: CourseColor;
  week: number;
  status: "completed" | "stale";
  generated_at: string;
};
export type StudentDashboard = {
  student: Student;
  courses: StudentCourse[];
  // Open checkpoints not yet answered, by course code then week.
  up_next?: StudentUpNext[];
  // Up to five, newest first. Weeks the student answered nothing in are left out.
  recent_reviews?: StudentRecentReview[];
};
export type StudentQuestionSetSummary = {
  id: string;
  week: number;
  difficulty: "easy" | "medium" | "hard";
  format: "mixed" | "mcq" | "mrq";
  created_at: string;
  question_count: number;
  share_token: string;
  // "missed" is a closed checkpoint the student never answered.
  state?: "open" | "missed";
  published_at?: string | null;
  closed_at?: string | null;
};
export type StudentCoursePageData = {
  course: { id?: string; code: string; name: string; term: string; color: CourseColor };
  question_sets: StudentQuestionSetSummary[];
};
export type StudentAnsweredQuestion = StudentQuestion & {
  selected_indices: number[];
  confidence: "low" | "medium" | "high";
  clarification: string;
};
export type StudentAnsweredQuestionSetSummary = {
  id: string;
  week: number;
  difficulty: "easy" | "medium" | "hard";
  format: "mixed" | "mcq" | "mrq";
  created_at: string;
  response_created_at: string;
  question_count: number;
  status?: "published" | "closed";
  published_at?: string | null;
  closed_at?: string | null;
};
export type StudentAnsweredCoursePageData = {
  course: { id?: string; code: string; name: string; term: string; color: CourseColor };
  question_sets: StudentAnsweredQuestionSetSummary[];
};
export type StudentAnsweredQuestionSetDetail = {
  id: string;
  week: number;
  difficulty: "easy" | "medium" | "hard";
  format: "mixed" | "mcq" | "mrq";
  created_at: string;
  response_created_at: string;
  course: { code: string; name: string; term: string; color: CourseColor };
  questions: StudentAnsweredQuestion[];
};
export type InsightJob = {
  id: string;
  course_id: string;
  week: number;
  status: "queued" | "running" | "completed" | "failed";
  model: string;
  error: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
};
export type InstructorInsightStatus = {
  week: number;
  status: InsightJob["status"] | null;
  error: string | null;
  insight_status: "completed" | "stale" | "failed" | null;
  generated_at: string | null;
  class_status: "queued" | "running" | "completed" | "failed" | "stale" | null;
  class_completed_at: string | null;
  // Personal reviews for the week by status. While a run is going, stale ones turn completed
  // or failed one by one; enrolled is the class size.
  student_reviews?: {
    completed: number;
    failed: number;
    stale: number;
    running: boolean;
    enrolled: number;
  };
};
export type InsightSummary = {
  week: number;
  status: "completed" | "stale" | "failed";
  model: string;
  generated_at: string;
  updated_at: string;
  insight_count: number;
  gap_count: number;
  misconception_count: number;
};
export type InsightItem = {
  type: "gap" | "misconception";
  concept: string;
  explanation: string;
  source_ids: string[];
  source_questions: string[];
};
export type StudentInsightQuestion = {
  id: string;
  concept: string;
  prompt: string;
  options: string[];
  selected_indices: number[];
  confidence: "low" | "medium" | "high";
  clarification: string;
  correct_indices: number[];
  explanation: string;
};
export type StudentInsightDetail = {
  course: { id: string; code: string; name: string; term: string; color: CourseColor };
  week: number;
  status: "completed" | "stale" | "failed";
  model: string;
  generated_at: string;
  updated_at: string;
  insights: {
    summary: string;
    reinforcement_summary?: string | null;
    insights: InsightItem[];
    sources?: QuestionSet["sources"];
  };
  questions: StudentInsightQuestion[];
};

export type ConfidenceLevel = "low" | "medium" | "high";
export type ConfidenceCounts = Record<ConfidenceLevel, number>;
export type ConfidenceByOutcome = { right: ConfidenceCounts; wrong: ConfidenceCounts };
export type QuestionResult = {
  id: string;
  concept: string;
  type: "mcq" | "mrq";
  prompt: string;
  explanation: string;
  right_count: number;
  wrong_count: number;
  confidence: ConfidenceByOutcome;
  // Reports saved before missed_count existed don't have it.
  options: {
    text: string;
    correct: boolean;
    count: number;
    missed_count?: number;
    confidence: ConfidenceCounts;
    analysis?: OptionAnalysis | null;
  }[];
  notes: { text: string; selected_indices: number[]; confidence: ConfidenceLevel; correct: boolean }[];
};
export type CheckpointResultsData = {
  id: string;
  week: number;
  status: "published" | "closed";
  difficulty: "easy" | "medium" | "hard";
  format: "mixed" | "mcq" | "mrq";
  created_at: string;
  published_at?: string | null;
  closed_at?: string | null;
  question_count: number;
  enrolled_count: number;
  submitted_count: number;
  last_submitted_at: string | null;
  average_score: number | null;
  confidence: ConfidenceByOutcome;
  questions: QuestionResult[];
};

export type ClassInsightMisconception = {
  statement: string;
  // Older saved reports don't have this. They show as AI suggested.
  edited?: boolean;
};
export type ClassInsightQuestion = Omit<QuestionResult, "options"> & {
  // Reports saved before misconceptions existed don't have the last field.
  options: (Omit<QuestionResult["options"][number], "analysis"> & {
    misconception?: ClassInsightMisconception | null;
  })[];
  number: number;
  set_id: string;
  set_position: number;
  answered: number;
  percent_correct: number | null;
  notes: (QuestionResult["notes"][number] & { id: string })[];
  generation_origin?: "current" | "reinforcement";
  reinforcement_weeks?: number[];
};
export type ClassInsightWeek = {
  week: number;
  percent_correct: number | null;
  responded_count: number;
  enrolled_count: number;
  checkpoint_count: number;
  difficulty_mix: Record<"easy" | "medium" | "hard", number>;
  open: boolean;
};
export type ClassInsightNumbers = {
  week: number;
  enrolled_count: number;
  responded_count: number;
  completed_all_count: number;
  checkpoint_count: number;
  question_count: number;
  percent_correct: number | null;
  questions_under_half: number;
  student_spread: { label: string; count: number }[];
  history: ClassInsightWeek[];
  sources: Record<string, { location: string }>;
  questions: ClassInsightQuestion[];
  reinforcement_performance?: ClassReinforcementPerformance[];
};
export type ClassReinforcementPerformance = {
  insight_week: number;
  question_count: number;
  responded_count: number;
  answer_count: number;
  correct_count: number;
  percent_correct: number | null;
  low_confidence_correct: number;
  high_confidence_wrong: number;
  questions: {
    question_id: string;
    concept: string;
    answered: number;
    percent_correct: number | null;
    low_confidence_correct: number;
    high_confidence_wrong: number;
  }[];
};
export type ClassInsightCard = {
  title: string;
  question_ids: string[];
  wrong_options: { question_id: string; option_index: number }[];
  basis: "notes_and_wording" | "option_wording" | "question_wording" | "cant_tell";
  reason: string | null;
  reasoning: string;
  note_ids: string[];
  pick_up: string | null;
  source_ids: string[];
};
export type ClassInsightReport = {
  week: number;
  status: "queued" | "running" | "completed" | "failed" | "stale" | null;
  model?: string;
  numbers?: ClassInsightNumbers | null;
  report?: {
    summary: string;
    reinforcement_summary?: string | null;
    cards: ClassInsightCard[];
  } | null;
  error?: string | null;
  completed_at?: string | null;
  generated_at?: string | null;
};

export type QuizSchedule = {
  id: string;
  week: number;
  count: number;
  difficulty: QuestionSetSummary["difficulty"];
  format: QuestionSetSummary["format"];
  run_at: string;
  status: "scheduled" | "running" | "completed" | "failed";
  error: string | null;
  question_set_id: string | null;
  reinforcement_insight_count: number;
  reinforcement_weeks: number[];
  reinforcement_count: number;
  // The focus text the instructor gave for the drafts.
  instructions?: string;
};
