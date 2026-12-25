const { GoogleGenerativeAI } = require("@google/generative-ai");
require("dotenv").config();

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const generateFinancialAdvice = async (req, res) => {
  try {
    const {
      name,
      age,
      monthly_income,
      financial_goal,
      location,
      preferred_language,
      business_type,
      existing_savings,
      risk_tolerance,
    } = req.body || {};

    const parsedAge = Number(age);
    const parsedIncome = Number(monthly_income);
    const parsedSavings = Number(existing_savings);

    if (
      typeof name !== "string" || !name.trim() || name.trim().length > 120 ||
      !Number.isFinite(parsedAge) || parsedAge < 1 || parsedAge > 120 ||
      !Number.isFinite(parsedIncome) || parsedIncome < 0 || parsedIncome > 1000000000 ||
      typeof financial_goal !== "string" || !financial_goal.trim() || financial_goal.trim().length > 1000 ||
      typeof location !== "string" || !location.trim() || location.trim().length > 150 ||
      typeof preferred_language !== "string" || !preferred_language.trim() || preferred_language.trim().length > 50 ||
      typeof business_type !== "string" || !business_type.trim() || business_type.trim().length > 150 ||
      existing_savings === undefined || existing_savings === null || existing_savings === "" ||
      !Number.isFinite(parsedSavings) || parsedSavings < 0 || parsedSavings > 10000000000 ||
      typeof risk_tolerance !== "string" || !["low", "medium", "high"].includes(risk_tolerance.trim().toLowerCase())
    ) {
      return res.status(400).json({ error: "Missing or invalid required profile/financial fields." });
    }

    const safeName = name.trim();
    const safeGoal = financial_goal.trim();
    const safeLocation = location.trim();
    const safeLanguage = preferred_language.trim();
    const safeBusinessType = business_type.trim();
    const safeRisk = risk_tolerance.trim().toLowerCase();

    const prompt = `You are a highly experienced financial advisor with deep expertise in personal finance, investment planning, and financial regulations. Generate a detailed, comprehensive financial advice report for ${safeName} with the following profile:

**Client Profile:**
- Name: ${safeName}
- Age: ${parsedAge}
- Monthly Income: ₹${parsedIncome}
- Financial Goal: ${safeGoal}
- Location: ${safeLocation}
- Preferred Language: ${safeLanguage}
- Business Type: ${safeBusinessType}
- Existing Savings: ₹${parsedSavings}
- Risk Tolerance: ${safeRisk}

Please provide an in-depth, long-form analysis roughly 2 to 3 pages long. Structure your response into clear sections and include detailed discussion, actionable advice, and practical examples. Incorporate the following schemes, guidelines, and frameworks into your advice:

1. **Personalized Financial Planning Framework for ${safeName}:** 
   - Assessment of ${safeName}'s current financial status including cash flow, assets, liabilities, and net worth.
   - Goal setting (short-term, medium-term, long-term) with timelines and measurable milestones tailored to ${safeName}'s specific situation.
  
2. **Budgeting and Cash Flow Management for ${safeName}:**
   - Strategies for tracking income and expenses based on ${safeName}'s ₹${parsedIncome} monthly income.
   - Recommendations for discretionary spending control and automated savings considering ${safeName}'s family and business needs.

3. **Investment Planning for ${safeName}:**
   - Diversified investment options aligned with ${safeName}'s ${safeRisk} risk tolerance and financial goals.
   - Explanation of risk vs. return for different asset classes (equities, bonds, mutual funds, real estate, etc.) suitable for ${safeName}'s profile.
   - Suggestions on tax-efficient investment vehicles relevant to ${safeName}'s location in ${safeLocation}.

4. **Savings Plans and Emergency Funds for ${safeName}:**
   - Step-by-step savings strategies to build and maintain an emergency fund covering 3 to 6 months of expenses for ${safeName}.
   - Advice on systematic savings and high-yield accounts considering ${safeName}'s current savings of ₹${parsedSavings}.

5. **Risk Management and Insurance for ${safeName}:**
   - Evaluation of insurance needs (life, health, business, disability, etc.) to protect ${safeName} against unforeseen events.
   - Risk mitigation techniques consistent with ${safeName}'s stated ${safeRisk} risk tolerance.

6. **Retirement Planning for ${safeName}:**
   - Estimation of retirement needs and income replacement ratios for ${safeName} at age ${parsedAge}.
   - Utilizing employer-sponsored plans, IRAs, and other retirement accounts available based on ${safeName}'s location in ${safeLocation}.

7. **Tax Planning Guidelines for ${safeName}:**
   - Strategies for tax optimization including use of tax-advantaged accounts, deductions, credits, and income timing for ${safeName}.
   - Compliance with local tax regulations and incentives in ${safeLocation}.

8. **Debt Management and Credit Strategies for ${safeName}:**
   - Prioritizing high-interest debt repayments for ${safeName}'s financial situation.
   - Advice on debt consolidation or refinancing if applicable to ${safeName}'s circumstances.

9. **Location-Specific Financial Considerations for ${safeName}:**
   - Relevant local financial regulations, market conditions, and investment products in ${safeLocation}.
   - Economic and tax environment affecting ${safeName}'s financial decisions in ${safeLocation}.

10. **Business Financial Guidelines for ${safeName}:**
    - Recommendations for managing business income and expenses for ${safeName}'s ${safeBusinessType} business.
    - Strategies for separating personal and business finances for ${safeName}.
    - Advice on business savings, reinvestment, and growth opportunities for ${safeName}'s specific business type.

11. **Personalized Action Plan Summary for ${safeName}:**
    - Clear, prioritized steps for implementation tailored to ${safeName}'s specific situation.
    - Recommended timeline for reviews and adjustments for ${safeName}.
    - Suggestions for ongoing financial education and professional consultations for ${safeName}.

Ensure the entire response is written exclusively in ${safeLanguage}. Use clear, formal, and engaging language that educates ${safeName}, emphasizing practical and customized advice. Address ${safeName} directly throughout the response to make it more personal and relevant. Avoid brevity and elaborate on each section with rich detail so ${safeName} gains a deep understanding and a concrete roadmap to follow.

Make the advice feel personal and directly addressed to ${safeName}, using their name throughout the response to create a more engaging and personalized experience and in ans do not provide date.`;

    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: {
        maxOutputTokens: 2048,
        temperature: 0.4
      }
    });
    const result = await model.generateContent([prompt]);

    const candidate = result.response?.candidates?.[0];
    const responseText = candidate?.content?.parts?.map((p) => p.text || "").join("").trim();

    if (!responseText) {
      return res.status(502).json({ error: "Unable to generate financial advice right now." });
    }

    return res.json({
      financial_advice: responseText,
      truncated: candidate?.finishReason === "MAX_TOKENS"
    });
  } catch (error) {
    console.error("Financial advice generation error:", error.message);
    return res.status(500).json({ error: "Failed to generate financial advice." });
  }
};

// New function for dynamic chatbot conversations
const chatWithBot = async (req, res) => {
  try {
    const rawMessage = req.body?.message;
    const rawHistory = req.body?.conversationHistory;

    if (typeof rawMessage !== "string" || !rawMessage.trim()) {
      return res.status(400).json({ error: "Message is required." });
    }
    if (rawMessage.trim().length > 2000) {
      return res.status(400).json({ error: "Message cannot exceed 2000 characters." });
    }

    const sanitizedHistory = Array.isArray(rawHistory)
      ? rawHistory
          .filter(
            (msg) =>
              msg &&
              typeof msg.content === "string" &&
              msg.content.trim() &&
              (msg.role === "user" || msg.role === "bot" || msg.role === "assistant")
          )
          .slice(-12)
          .map((msg) => ({
            role: msg.role === "user" ? "user" : "bot",
            content: msg.content.trim().slice(0, 1500)
          }))
      : [];

    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: {
        maxOutputTokens: 1024,
        temperature: 0.5
      }
    });

    // Create a context-aware prompt for the financial chatbot
    const systemPrompt = `You are "Dhan Sarthi", a knowledgeable and friendly financial advisor specializing in Indian financial markets, government schemes, and personal finance. You help users with:

1. **Personal Finance Questions**: Budgeting, saving, investing, debt management
2. **Investment Advice**: Mutual funds, stocks, bonds, real estate, gold, etc.
3. **Government Schemes**: PM schemes, subsidies, loans, and financial assistance programs
4. **Tax Planning**: Income tax, GST, tax-saving investments
5. **Business Finance**: Small business funding, MSME schemes, business planning
6. **Financial Education**: Basic concepts, market understanding, risk management

Guidelines:
- Provide practical, actionable advice
- Be conversational and friendly
- Keep responses concise but informative (2-4 sentences for simple questions, up to 6-8 sentences for complex topics)
- Include specific examples when relevant
- Mention relevant government schemes when applicable
- Always prioritize user's financial well-being and safety
- If you don't know something specific, suggest consulting a professional
- Use simple language that's easy to understand

Current conversation context:`;

    // Build bounded conversation context
    let conversationContext = systemPrompt;
    if (sanitizedHistory.length > 0) {
      conversationContext += "\n\nPrevious conversation:\n";
      sanitizedHistory.forEach((msg) => {
        conversationContext += `${msg.role === "user" ? "User" : "Dhan Sarthi"}: ${msg.content}\n`;
      });
    }

    const fullPrompt = `${conversationContext}\n\nUser: ${rawMessage.trim()}\n\nDhan Sarthi:`;

    const result = await model.generateContent([fullPrompt]);
    const responseText = result.response?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!responseText) {
      return res.status(502).json({ error: "Unable to generate a response right now." });
    }

    return res.json({
      response: responseText,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error("Chat error:", error.message);
    return res.status(500).json({ error: "Failed to process chat message." });
  }
};

module.exports = { generateFinancialAdvice, chatWithBot };
