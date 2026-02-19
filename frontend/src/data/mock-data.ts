import { Chat, PdfFile, MindmapNode } from '@/types/chat';

const now = new Date();
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
const yesterday = new Date(today.getTime() - 86400000);
const threeDaysAgo = new Date(today.getTime() - 86400000 * 3);
const lastWeek = new Date(today.getTime() - 86400000 * 6);

export const mockChats: Chat[] = [
  {
    id: 'chat-1',
    title: 'Understanding Neural Networks',
    messages: [
      { id: 'm1', role: 'user', content: 'Can you explain how neural networks work based on this paper?', timestamp: new Date(today.getTime() + 36000000) },
      { id: 'm2', role: 'ai', content: '## Neural Networks Overview\n\nBased on the document, neural networks are computational models inspired by biological neural systems. Here are the key points:\n\n### Architecture\n- **Input Layer**: Receives raw data\n- **Hidden Layers**: Process and transform features\n- **Output Layer**: Produces predictions\n\n### Training Process\n\n```python\ndef train(model, data, epochs=100):\n    for epoch in range(epochs):\n        loss = model.forward(data)\n        model.backward(loss)\n        model.update_weights()\n```\n\nThe paper highlights that **deeper networks** capture more abstract representations, leading to better performance on complex tasks.\n\n> "The universal approximation theorem guarantees that a sufficiently wide network can approximate any continuous function."\n\nWould you like me to elaborate on any specific aspect?', timestamp: new Date(today.getTime() + 36010000) },
    ],
    createdAt: new Date(today.getTime() + 36000000),
    updatedAt: new Date(today.getTime() + 36010000),
  },
  {
    id: 'chat-2',
    title: 'Research Methodology Review',
    messages: [
      { id: 'm3', role: 'user', content: 'What methodology does this paper use?', timestamp: yesterday },
      { id: 'm4', role: 'ai', content: 'The paper employs a **mixed-methods approach** combining:\n\n| Method | Purpose | Sample Size |\n|--------|---------|-------------|\n| Survey | Quantitative data | n=500 |\n| Interviews | Qualitative insights | n=30 |\n| Case Studies | Deep analysis | 5 cases |\n\nThis triangulation strategy strengthens the validity of findings.', timestamp: new Date(yesterday.getTime() + 5000) },
    ],
    createdAt: yesterday,
    updatedAt: yesterday,
  },
  {
    id: 'chat-3',
    title: 'Data Analysis Help',
    messages: [
      { id: 'm5', role: 'user', content: 'Can you help me understand the statistical analysis in Chapter 4?', timestamp: threeDaysAgo },
      { id: 'm6', role: 'ai', content: 'Chapter 4 uses several statistical techniques:\n\n1. **Regression Analysis** — to identify relationships between variables\n2. **ANOVA** — for comparing group means\n3. **Chi-square Test** — for categorical data analysis\n\nThe p-values reported are all below 0.05, indicating statistical significance.', timestamp: new Date(threeDaysAgo.getTime() + 5000) },
    ],
    createdAt: threeDaysAgo,
    updatedAt: threeDaysAgo,
  },
  {
    id: 'chat-4',
    title: 'Literature Review Summary',
    messages: [
      { id: 'm7', role: 'user', content: 'Summarize the literature review section', timestamp: lastWeek },
      { id: 'm8', role: 'ai', content: 'The literature review covers three main themes:\n\n- **Historical Context**: Evolution of the field from 1990-2024\n- **Current State**: Recent advances and key contributors\n- **Research Gaps**: Areas requiring further investigation\n\nThe authors identify a significant gap in cross-domain applications.', timestamp: new Date(lastWeek.getTime() + 5000) },
    ],
    createdAt: lastWeek,
    updatedAt: lastWeek,
  },
];

export const mockPdfs: PdfFile[] = [
  { id: 'pdf-1', name: 'research-paper-2024.pdf', size: 2400000, pages: 24, status: 'processed', progress: 100 },
  { id: 'pdf-2', name: 'thesis-draft-v3.pdf', size: 5100000, pages: 87, status: 'processing', progress: 65 },
];

export const mockMindmapData: MindmapNode = {
  id: 'root',
  label: 'Document Overview',
  children: [
    {
      id: 'ch1',
      label: 'Introduction',
      children: [
        { id: 'ch1-1', label: 'Background' },
        { id: 'ch1-2', label: 'Objectives' },
        { id: 'ch1-3', label: 'Scope' },
      ],
    },
    {
      id: 'ch2',
      label: 'Methodology',
      children: [
        { id: 'ch2-1', label: 'Data Collection' },
        { id: 'ch2-2', label: 'Analysis Framework' },
      ],
    },
    {
      id: 'ch3',
      label: 'Results',
      children: [
        { id: 'ch3-1', label: 'Key Findings' },
        { id: 'ch3-2', label: 'Statistical Analysis' },
        { id: 'ch3-3', label: 'Visualizations' },
      ],
    },
    {
      id: 'ch4',
      label: 'Discussion',
      children: [
        { id: 'ch4-1', label: 'Interpretation' },
        { id: 'ch4-2', label: 'Limitations' },
      ],
    },
    {
      id: 'ch5',
      label: 'Conclusion',
      children: [
        { id: 'ch5-1', label: 'Summary' },
        { id: 'ch5-2', label: 'Future Work' },
      ],
    },
  ],
};

export const mockAiResponses = [
  "## Document Summary\n\nBased on my analysis of the uploaded document, here are the key findings:\n\n### Main Points\n\n1. **Core Thesis**: The document presents a comprehensive framework for understanding complex systems through multi-layered analysis.\n\n2. **Methodology**: The authors employed a mixed-methods approach, combining quantitative data analysis with qualitative case studies.\n\n3. **Key Findings**:\n   - Pattern recognition accuracy improved by 34% using the proposed method\n   - Cross-validation results showed consistent performance across datasets\n   - The framework generalizes well to unseen domains\n\n### Code Example\n\n```python\ndef analyze_document(doc):\n    sections = doc.extract_sections()\n    return {\n        'summary': summarize(sections),\n        'key_points': extract_points(sections)\n    }\n```\n\nWould you like me to dive deeper into any specific section?",

  "The document discusses several interconnected themes:\n\n- **Innovation in AI**: How recent advances in transformer architectures have revolutionized natural language processing\n- **Ethical Considerations**: The importance of responsible AI development and deployment\n- **Practical Applications**: Real-world use cases in healthcare, education, and finance\n\n> \"The future of AI lies not in replacing human intelligence, but in augmenting it.\"\n\nThis perspective aligns with current trends in **human-AI collaboration** research. The authors present compelling evidence from 12 case studies spanning three continents.",

  "### Quick Analysis\n\nI've identified **3 main sections** in your document:\n\n| Section | Pages | Key Topic |\n|---------|-------|-----------|\n| Introduction | 1-5 | Problem statement & motivation |\n| Methods | 6-15 | Experimental design & protocols |\n| Results | 16-22 | Findings & statistical analysis |\n\nThe document appears to be well-structured with clear logical flow. The methodology section is particularly detailed, providing reproducible experimental procedures.\n\n**Strengths:**\n- Rigorous statistical analysis\n- Clear data visualizations\n- Comprehensive literature review\n\n**Areas for improvement:**\n- Limited discussion of edge cases\n- Could benefit from more diverse datasets",
];

export const suggestedPrompts = [
  { icon: '📄', text: 'Summarize this document', description: 'Get a concise overview of the key points' },
  { icon: '🔍', text: 'Find key insights', description: 'Extract the most important takeaways' },
  { icon: '❓', text: 'What are the main arguments?', description: 'Identify the core thesis and reasoning' },
  { icon: '📊', text: 'Analyze the data presented', description: 'Break down charts, tables and statistics' },
];
