# Adharsh Bencher AI Chat

## Setup Instructions

### Backend Setup
1. Open a terminal and navigate to the `backend` folder:
   ```cmd
   cd backend
   ```
2. Install Python dependencies:
   ```cmd
   pip install -r requirements.txt
   ```
3. Start the FastAPI server:
   ```cmd
   uvicorn main:app --reload
   ```
*(The server will run on http://localhost:8000 and load the AI model locally)*

### Frontend Setup
1. Open a separate terminal and navigate to the `frontend` folder:
   ```cmd
   cd frontend
   ```
2. Install Node dependencies:
   ```cmd
   npm install
   ```
3. Start the React development server:
   ```cmd
   npm run dev
   ```
*(The frontend will be accessible at http://localhost:5173 - Check your terminal for the exact link)*
