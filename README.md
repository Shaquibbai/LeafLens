# LeafLens

**A collaborative crop-health platform for farmers and agricultural experts.**

LeafLens is a farmer-focused platform designed to connect agricultural communities, support crop-disease discussions, and provide location-based agricultural insights.

The platform has two core components:

- **Farmer Community:** Farmers can share crop images, discuss potential diseases, exchange advice, and receive recommendations from verified agricultural experts.
- **Agricultural Intelligence:** A geographic information system that visualizes crop distribution, crop growth, and disease outbreaks across Bangladesh, with the ability to explore information at different administrative levels.

## Core Features

### Farmer Community
- User registration and authentication
- Farmer profiles
- Crop-related image posts
- Comments and discussions
- Verified agricultural consultant accounts
- Expert recommendations and consultation records

### Agricultural Information System
- Interactive Bangladesh map
- Division, district, and upazila-level exploration
- Crop distribution visualization
- Crop growth information
- Disease outbreak visualization
- Location-associated farmer submissions

### Location Support
- Device-based location detection
- Manual administrative location selection
- Location association with crop submissions

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS, shadcn/ui |
| Routing | React Router |
| HTTP Client | Axios |
| Icons | Lucide React |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL 16 |
| ORM | Prisma 7 |
| Authentication | JWT, bcryptjs |
| Validation | Zod |
| Image Storage | PostgreSQL BYTEA |
| Development Environment | Docker, Docker Compose |
| API Testing | Postman |
| Version Control | Git, GitHub |

## Project Structure

```text
LeafLens/
├── frontend/
│   ├── public/
│   ├── src/
│   └── package.json
│
├── backend/
│   ├── prisma/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── app.ts
│   │   └── server.ts
│   ├── prisma7.config.ts
│   └── package.json
│
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

## Prerequisites

Install the following before setting up the project:

- Node.js 24 or compatible version
- npm
- Git
- Docker Desktop with WSL2 support
- A code editor (Visual Studio Code or Google Antigravity)

## Local Development Setup

### 1. Clone the repository

```powershell
git clone <REPOSITORY_URL>
cd LeafLens
```

### 2. Start PostgreSQL

From the project root:

```powershell
docker compose up -d
```

Check the database container:

```powershell
docker compose ps
```

The development database uses:

- Database: `leaflens`
- Username: `leaflens_user`
- Host port: `5433`
- Container port: `5432`

### 3. Configure environment variables

From the project root:

```powershell
Copy-Item .env.example backend/.env
```

For local development, the example file contains the default Docker database connection.

Replace the JWT secret with a suitable local development secret.

Never commit `backend/.env` or any other file containing actual secrets.

### 4. Install and run the backend

```powershell
cd backend
npm install
npm run dev
```

The backend runs at:

`http://localhost:5000`

Health-check endpoint:

`http://localhost:5000/api/health`

### 5. Install and run the frontend

Open another terminal:

```powershell
cd frontend
npm install
npm run dev
```

The frontend runs at:

`http://localhost:5173`

### 6. Build the frontend

From the frontend directory:

```powershell
npm run build
```

### 7. Build the backend

From the backend directory:

```powershell
npm run build
```

## Database Development

LeafLens uses PostgreSQL with Prisma 7.

The database schema and migrations should be maintained centrally to keep all developers synchronized.

Once the shared Prisma schema is established, generate the client and apply migrations using the agreed team workflow.

Do not independently modify shared database migrations without coordinating with the database developer.

## Team Collaboration

The project follows a feature-branch workflow.

| Branch | Purpose |
|---|---|
| `main` | Stable project version |
| `develop` | Integration branch |
| `feature/frontend` | Frontend development |
| `feature/backend` | Backend development |
| `feature/database` | Database development |

### Collaboration Guidelines

1. Do not commit directly to `main`.
2. Develop features in the appropriate feature branch.
3. Submit pull requests to `develop`.
4. Review and test changes before merging.
5. Keep dependencies and environment configurations consistent.
6. Coordinate database schema and migration changes with the database developer.

## Development Status

**Foundation setup completed:**
- React + TypeScript frontend initialized
- Tailwind CSS configured
- Frontend dependencies installed
- Express + TypeScript backend initialized
- Prisma 7 installed and configured
- PostgreSQL 16 running through Docker
- Database connection verified
- Initial API health-check endpoint working

**Feature development:** Not yet started.

## Important Notes

- Use the same major versions of shared dependencies across the team.
- Never commit `.env` files or production credentials.
- Keep PostgreSQL database configuration consistent across developers.
- Store image binaries separately from ordinary post and feed metadata.
- Coordinate schema changes before implementing database-dependent API features.

---

**LeafLens — Connecting farmers, agricultural experts, and crop-health information.**