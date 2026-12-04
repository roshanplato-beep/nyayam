// The 10-question feedback survey. Shared by the form (client) and the API validation (server).
export const SURVEY = [
  { id: "q1", text: "Most-used feature?", options: ["Voice Q&A", "Section mapper", "Filing checklist", "Fee helper"] },
  { id: "q2", text: "How accurate did answers feel?", options: ["Very", "Mostly", "Sometimes", "Not at all"] },
  { id: "q3", text: "Did you prefer speaking or typing?", options: ["Speaking", "Typing", "Both"] },
  { id: "q4", text: "Language used most?", options: ["Tamil", "Telugu", "Hindi", "English", "Mix"] },
  { id: "q5", text: "How often would you use it?", options: ["Daily", "Weekly", "Monthly", "Rarely"] },
  { id: "q6", text: "What do you need most?", options: ["Procedure answers", "Deadlines", "Drafting", "Case tracking"] },
  { id: "q7", text: "Did citations help you trust it?", options: ["A lot", "Some", "Not much"] },
  { id: "q8", text: "Would you pay monthly?", options: ["No", "Up to ₹99", "₹100–299", "₹300+"] },
  { id: "q9", text: "Who should pay?", options: ["Me", "Chambers or firm", "College", "Bar association"] },
  { id: "q10", text: "Would you recommend it to a friend?", options: ["Yes", "Maybe", "No"] },
] as const;

export type SurveyId = (typeof SURVEY)[number]["id"];
