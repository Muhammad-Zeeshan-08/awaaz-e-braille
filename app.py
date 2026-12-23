"""
AI-Based Urdu Braille Recognition & Text-to-Speech System - Dashboard Interface
"""

import streamlit as st
import cv2
import numpy as np
import html
import time

from src.recognition.braille_recognition import UrduBrailleRecognizer
from src.tts.urdu_tts import UrduTTSEngine
from src.utils.helpers import draw_braille_annotations

# Streamlit Page Setup
st.set_page_config(
    page_title="Urdu Braille AI System",
    page_icon="⠃",
    layout="wide"
)

# Initialize Session State Modules safely
if "recognizers" not in st.session_state:
    st.session_state.recognizers = {1: UrduBrailleRecognizer(grade=1), 2: UrduBrailleRecognizer(grade=2)}

if "tts_engine" not in st.session_state:
    st.session_state.tts_engine = UrduTTSEngine()

# Header Section
st.title("AI-Based Urdu Braille Recognition & Text-to-Speech System")
st.markdown("""
*An intelligent computer vision accessibility pipeline translating Urdu Grade-1 Braille into text and synthesized audio.*
""")
st.info(
    "✨ The new interactive app (tap cells on the photo, tap words to hear them, "
    "read-along audio, Learn tab with dot pad and quiz) runs separately: start it with "
    "`run_mobile.bat` (double-click it) and open http://localhost:8000"
)
st.divider()

# Sidebar Control
st.sidebar.header("Control Panel")
show_preprocessing = st.sidebar.checkbox("Show Debug Preprocessing Stages", value=True)
grade = st.sidebar.radio("Braille Grade", options=[1, 2], format_func=lambda g: f"Grade {g}" + (" (contractions)" if g == 2 else ""))

# Main Image Input Area
uploaded_file = st.sidebar.file_uploader(
    "Choose a Braille Image", 
    type=["jpg", "jpeg", "png", "webp"]
)

if uploaded_file is not None:
    # Safely convert image byte stream to OpenCV BGR array
    file_bytes = np.frombuffer(uploaded_file.read(), dtype=np.uint8)
    image_bgr = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)

    if image_bgr is None:
        st.error("Error: Failed to decode image file. Please upload a valid JPG, PNG, or WEBP image.")
    else:
        col1, col2 = st.columns([1, 1])

        with col1:
            st.subheader("Original Input Image")
            st.image(cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB), use_container_width=True)

        # Results are kept in session_state: every Streamlit widget click re-runs
        # the script, so without this the "Synthesize" button below would wipe
        # out the recognition results (and its own audio) on the very click
        # that requested it.
        upload_key = (uploaded_file.name, uploaded_file.size, grade)
        if st.session_state.get("upload_key") != upload_key:
            st.session_state.upload_key = upload_key
            st.session_state.pop("results", None)
            st.session_state.pop("audio", None)

        if st.button("Run Braille Recognition Pipeline", type="primary"):
            start_time = time.perf_counter()
            with st.spinner("Processing image and recognizing Braille cells..."):
                st.session_state.results = st.session_state.recognizers[grade].recognize(image_bgr)
            st.session_state.elapsed = time.perf_counter() - start_time
            st.session_state.pop("audio", None)

        results = st.session_state.get("results")
        if results is not None:
            elapsed_time = st.session_state.elapsed
            st.success(f"Pipeline executed in {elapsed_time:.2f} seconds!")

            # Performance & Analytics Metrics Display
            m1, m2, m3 = st.columns(3)
            m1.metric("Detected Dots", results["detected_dots_count"])
            m2.metric("Extracted Cells", results["detected_cells_count"])
            m3.metric("Processing Time", f"{elapsed_time * 1000:.0f} ms")

            # Cell boxes are in the preprocessed (cropped + resized) image's
            # coordinates, so draw them there; drawing on the raw photo put
            # them in the wrong place.
            annotated_img = draw_braille_annotations(results["prep_stages"]["resized"], results["cell_details"])

            with col2:
                st.subheader("Detected Cell Annotations")
                st.image(cv2.cvtColor(annotated_img, cv2.COLOR_BGR2RGB), use_container_width=True)

            # Preprocessing Debug Pipeline
            if show_preprocessing:
                st.divider()
                st.subheader("Computer Vision Preprocessing Pipeline Stages")
                p_cols = st.columns(4)
                stages = results["prep_stages"]
                p_cols[0].image(stages["gray"], caption="1. Grayscale", use_container_width=True)
                p_cols[1].image(stages["paper_mask"], caption="2. Paper mask (white = searched)", use_container_width=True)
                p_cols[2].image(stages["enhanced"], caption="3. Dot response (bright = dot)", use_container_width=True)
                p_cols[3].image(stages["binary"], caption="4. Dot mask", use_container_width=True)

            # Recognized Urdu Text Results Box
            st.divider()
            st.subheader("Recognized Urdu Unicode Text Output")
            urdu_text = results["urdu_text"]

            st.markdown(
                f"""
                <div style="background-color:#F0F2F6;padding:20px;border-radius:10px;text-align:right;">
                    <h1 style="color:#111;font-family:'Noto Nastaliq Urdu', 'Arial';">{html.escape(urdu_text)}</h1>
                </div>
                """,
                unsafe_allow_html=True
            )

            # Text-to-Speech Engine Integration
            st.divider()
            st.subheader("Text-to-Speech Synthesizer")

            if st.button("🔊 Synthesize Urdu Speech"):
                with st.spinner("Generating speech..."):
                    st.session_state.audio = st.session_state.tts_engine.synthesize(urdu_text)

            if "audio" in st.session_state:
                audio, mime, status_msg = st.session_state.audio
                if audio:
                    ext = "wav" if mime == "audio/wav" else "mp3"
                    st.info(f"Engine Status: {status_msg}")
                    st.audio(audio, format=mime)
                    st.download_button(
                        label=f"Download Generated Urdu Audio (.{ext})",
                        data=audio,
                        file_name=f"urdu_braille_speech.{ext}",
                        mime=mime,
                    )
                else:
                    st.error(f"Audio Synthesis failed: {status_msg}")

else:
    st.info("Please upload a Braille image via the sidebar to begin processing.")