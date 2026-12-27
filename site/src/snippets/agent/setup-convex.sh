TOKEN=$(openssl rand -hex 32)
npx convex env set AI_FEEDBACK_TOKEN $TOKEN
echo "AI_FEEDBACK_TOKEN=$TOKEN" >> .env.local
echo "AI_FEEDBACK_URL=https://your-deployment.convex.site/ai-feedback" >> .env.local
