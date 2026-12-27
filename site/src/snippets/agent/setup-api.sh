echo "AI_FEEDBACK_TOKEN=$(openssl rand -hex 32)" >> .env.local
echo "AI_FEEDBACK_URL=http://localhost:3000/api/feedback/agent" >> .env.local
