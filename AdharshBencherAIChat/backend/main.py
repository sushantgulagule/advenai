from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from transformers import pipeline
import requests
import threading
import fitz  # PyMuPDF

app = FastAPI(title="Adharsh Bencher AI Chat API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

generator = None
qa_pipeline = None
pdf_context = ""

def load_model():
    global generator, qa_pipeline
    generator = pipeline('text-generation', model='distilgpt2')
    qa_pipeline = pipeline('question-answering', model='distilbert-base-cased-distilled-squad')

@app.on_event("startup")
def startup_event():
    # Load the model in a background thread without deadlocking uvicorn
    threading.Thread(target=load_model, daemon=True).start()

class ChatRequest(BaseModel):
    message: str
    context: list[str] = []

def get_product_suggestions(query: str):
    query = query.lower()
    try:
        # Fetch all 20 products from Fakestore
        response = requests.get("https://fakestoreapi.com/products").json()
        
        search_terms = query.split()
        matched_products = []
        
        # Find exact matches in title or category
        for p in response:
            title = p["title"].lower()
            category = p["category"].lower()
            
            if any(term in title or term in category for term in search_terms if len(term) > 2):
                matched_products.append(p)
                
        # Fallback category matching
        if not matched_products:
            if any(w in query for w in ["shirt", "clothing", "clothes", "men", "women"]):
                matched_products = [p for p in response if "clothing" in p["category"].lower()]
            elif any(w in query for w in ["jewel", "ring", "gold", "silver", "bracelet"]):
                matched_products = [p for p in response if "jewelery" in p["category"].lower()]
            elif any(w in query for w in ["tech", "laptop", "phone", "electronics", "tv", "monitor", "drive"]):
                matched_products = [p for p in response if "electronics" in p["category"].lower()]
                
        # Limit to top 4 results
        if matched_products:
            return [{"title": p["title"], "price": p["price"], "image": p["image"]} for p in matched_products[:4]]
            
        # Return empty list if no match
        return []
    except Exception:
        return []

@app.post("/chat")
async def chat_endpoint(req: ChatRequest):
    if generator is None:
        return {"response": "AI model is still loading into memory, please wait a moment...", "products": []}
    
    prompt = f"The following is a conversation between a User and a helpful AI Assistant named Adharsh.\nUser: {req.message}\nAdharsh:"
    try:
        results = generator( prompt, 
                             max_length=150, 
                             num_return_sequences=1, 
                             truncation=True, 
                             do_sample=True,
                             temperature=0.7,
                             repetition_penalty=1.3,
                             pad_token_id=generator.tokenizer.eos_token_id )
        gen_text = results[0]['generated_text']
        ai_response = gen_text[len(prompt):].split("User:")[0].strip()
        # Clean up stray artifact repeats
        ai_response = ai_response.replace("Adharsh:", "").replace("User:", "").strip()
        if not ai_response or ai_response == req.message:
            ai_response = "I'm not exactly sure how to respond to that, but here are some suggestions!"
    except Exception as e:
        ai_response = f"Error generating response: {str(e)}"
    
    products = []
    # If the user asks for ANY kind of product/item, trigger the dynamic search
    search_triggers = ["buy", "price", "product", "phone", "laptop", "recommend", "best", "store", "shirt", "t-shirt", "clothes", "clothing", "list", "show", "search", "give", "want", "need", "ring", "gold", "electronics", "jacket", "monitor"]
    if any(k in req.message.lower() for k in search_triggers):
        matched = get_product_suggestions(req.message)
        if matched:
            products = matched
            if "suggestions!" in ai_response or len(ai_response) < 5:
                ai_response = f"I found some {req.message.split()[-1]} items for you:"
        # If no products matched, we just leave ai_response as the LLM's general answer
        elif len(ai_response) < 5:
             ai_response = "I'm not primarily a shopping bot for that category, but I'd love to chat about it! What would you like to know?"
            
    return {
        "response": ai_response,
        "products": products
    }

@app.post("/upload-pdf")
async def upload_pdf(file: UploadFile = File(...)):
    global pdf_context
    try:
        if not file.filename.endswith('.pdf'):
            raise HTTPException(status_code=400, detail="File must be a PDF")
            
        content = await file.read()
        
        # Extract text using PyMuPDF
        doc = fitz.open(stream=content, filetype="pdf")
        extracted_text = ""
        for page in doc:
            extracted_text += page.get_text()
            
        pdf_context = extracted_text.strip()
        
        if not pdf_context:
            raise HTTPException(status_code=400, detail="Could not extract text from PDF. It might be scanned or empty.")
            
        return {"message": f"Successfully loaded {file.filename}. Ready for questions!", "filename": file.filename}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

class AskPdfRequest(BaseModel):
    question: str

@app.post("/ask-pdf")
async def ask_pdf(req: AskPdfRequest):
    global pdf_context, qa_pipeline
    
    if not pdf_context:
        return {"response": "No PDF document is currently loaded. Please upload one first.", "products": []}
        
    if qa_pipeline is None:
        return {"response": "QA model is still loading into memory, please wait a moment...", "products": []}
        
    try:
        # Truncate context to ~10000 characters to prevent OOM errors on basic machines
        truncated_context = pdf_context[:10000]
        result = qa_pipeline(question=req.question, context=truncated_context)
        
        answer = result.get('answer', "I couldn't find a clear answer in the document.")
        return {"response": f"📄 Based on the document: {answer}", "products": []}
        
    except Exception as e:
        return {"response": f"Error analyzing document: {str(e)}", "products": []}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
