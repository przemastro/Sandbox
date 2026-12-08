FROM mcr.microsoft.com/playwright:v1.64.1-noble
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.js explore.js ./
USER pwuser
ENV PORT=4177
EXPOSE 4177
CMD ["node", "server.js"]
