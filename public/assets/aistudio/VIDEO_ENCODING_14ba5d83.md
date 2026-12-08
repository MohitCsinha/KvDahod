# Video Encoding Configuration

## Project
Kendriya Vidyalaya Dahod

## Source Video
school.mp4

## Video Specifications
- Original FPS: 30
- Resolution: 960x540
- Codec: H.264
- Audio: Removed
- Pixel Format: yuv420p

## Keyframe Configuration
- GOP Size: 1
- Keyframe Interval: Every frame
- Keyframes per second: 30
- Time between frames: Approximately 0.0333 seconds
- Encoding Quality: CRF 18
- Encoding Preset: Medium

## FFmpeg Command

ffmpeg -i "public/videos/school.mp4" -an -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -g 1 -keyint_min 1 -sc_threshold 0 -movflags +faststart "public/videos/school-frame-by-frame.mp4"

## GSAP Configuration
- GSAP: 3.15.1
- Plugin: ScrollTrigger
- Scrub: true
- Pin: true
- Ease: none

## Important
Every frame is an independent keyframe.
The original footage remains 30 FPS.
This improves random seeking but does not increase
the actual frame rate or guarantee smooth playback.
