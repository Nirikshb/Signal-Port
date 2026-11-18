FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package*.json apps/api/
COPY apps/web/package*.json apps/web/
COPY packages/sdk/package*.json packages/sdk/
RUN npm install
COPY . .
RUN npm run build
FROM node:22-alpine
WORKDIR /app
COPY --from=build /app ./
ENV PORT=4000
EXPOSE 4000
CMD ["npm","run","start","--workspace","@signalport/api"]
