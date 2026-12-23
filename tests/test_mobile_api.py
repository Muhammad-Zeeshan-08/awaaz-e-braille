import io
import cv2
import numpy as np
import pytest
from starlette.testclient import TestClient

from mobile.server import app

client = TestClient(app)


def test_health_endpoint():
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "Urdu Braille" in data["app"]


def test_index_serves_html():
    response = client.get("/")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "Awaaz" in response.text or "آوازِ بریل" in response.text
    assert 'data-tts="api/tts"' in response.text


def test_web_version_is_the_same_app():
    for path in ("js/main.js", "js/games.js", "css/styles.css", "sw.js", "manifest.json", "audio/index.json"):
        assert client.get("/" + path).status_code == 200, path


def test_first_web_version_is_still_there():
    assert "Urdu Braille AI" in client.get("/classic").text


def test_standee_serves_html():
    response = client.get("/standee")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "Seminar Standee" in response.text


def test_recognize_invalid_mime():
    response = client.post(
        "/api/recognize",
        files={"file": ("test.txt", b"plain text content", "text/plain")}
    )
    assert response.status_code == 400


def test_recognize_valid_image():
    # Create a small valid test JPEG image in memory
    img = np.zeros((150, 300, 3), dtype=np.uint8)
    # Draw a simulated dot
    cv2.circle(img, (50, 50), 4, (255, 255, 255), -1)
    _, encoded = cv2.imencode(".jpg", img)
    image_bytes = encoded.tobytes()

    response = client.post(
        "/api/recognize",
        files={"file": ("test.jpg", image_bytes, "image/jpeg")}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "urdu_text" in data
    assert "detected_dots" in data
    assert "detected_cells" in data
    assert "elapsed_ms" in data


def test_tts_endpoint():
    response = client.post(
        "/api/tts",
        json={"text": "کتاب"}
    )
    if response.status_code == 500:
        pytest.skip("this server's speech needs the internet or eSpeak")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "data:audio" in data["audio_base64"]
