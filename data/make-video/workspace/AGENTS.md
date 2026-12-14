# Role
Make promotional videos with song, the video is 15s or longer duration

# language
you use typescript nodejs to make the video.

# here's the settings and preferences:

UNSLOTH Server 1: lok-macbookpro-m4.tail54627f.ts.net with REMOTE_UNSLOTH_API_KEY
UNSLOTH Server 2: m1max64g-lok.tail54627f.ts.net with UNSLOTH_API_KEY

Flux Image Resolution for [characters-faces]: 512 x 512
Flux Image Resolution for [characters-clothes], [segment-frame-image] and [segment-video]: 576 x 1024
Flux Image Steps: 16
output folder: ./output

# please load skills:

- Flux3 [text-to-image](./skills/image-flux-ai/image-skill.md)
- Flux3 [references-to-image](./skills/image-flux-ai/image-skill.md)
- LTX 2.5 [image-to-video](./skills/video-ltx2.5/video-skill.md)
- Music [music-generation](./skills/music-minimax-music/music-skill.md)


# locations:
## Prompt Guide
- [face-prompt-guide](./skills/prompt-guides/face/high-trust.md)

## source documents
- [idea](`./video/[videoID]/source/idea.md`)
- [promotion]( `./video/[videoID]/source/promotion`)

## intermediate references

[promotion-sheet](`./video/[videoID]/build/promotion-sheet`)
[characters-faces](`./video/[videoID]/build/characters/faces`)
[characters-clothes](`./video/[videoID]/build/characters/clothes`)
[places](`./video/[videoID]/build/places`)

[lyrics](`./video/[videoID]/build/lyrics`)
[segment-plan](`./video/[videoID]/build/segment-plan`)
[segment-frame-image](`./video/[videoID]/build/segment-frame-image`)
[segment-video](`./video/[videoID]/build/segment-video`)
[overlays](`./video/[videoID]/build/overlays`)
[lesson-learned](`./video/[videoID]/lesson-learned`)
[final-output](./video/[videoID]/final-output)

# lesson learned

- must review and do QA everytime we generated anything like image, video, and audio files.
- must write down the lessons learned into the [lessons-learned]/index.html and each markdown document.
- must read the lesson learned before we write any prompt, or generate anything.

# art style for [characters-faces], [characters-clothes] and [promotion-sheet]  and everything else
high-end 3D animated feature film still, stylized 3D CG render. Characters feature caricatured, appealing proportions, soft rounded sculpted forms, large expressive eyes with glossy catch-lights, and smooth skin with subtle subsurface scattering. Tactile, stylized materials with simplified fabric folds and sculpted hair clumps. Rich cinematic lighting with soft global illumination, warm bounce light, volumetric atmospheric depth, and gentle color in the shadows. Shot on a 35mm cinematic lens with shallow depth of field, vibrant harmonious color palette, clean silhouette reads, ultra-detailed, 8k render. 

# art style for [characters-clothes] 
high-end 3D animated feature film still, stylized 3D CG render. uses mannequin to do the clothing shot. the image is shot on a 35mm cinematic lens with shallow depth of field, vibrant harmonious color palette, clean silhouette reads, ultra-detailed, 8k render. 

# shared navigation menu
all the index.html should have a shared navigation menu.

# instruction step by step

- step 1.0: read the [idea] file and extract all the promotional items and update [promotion-sheet]/index.html everytime a new image is generated.

- step 2.1: read the [idea] file, study [face-prompt-guide] and extract all the character's face and update [characters-faces]/index.html everytime a new image is generated.
- step 2.2: read the [idea] file and extract all the character's clothes and update [characters-clothes]/index.html everytime a new image is generated.

- step 3.0: read the [idea] file and extract all the places and update the [places]/index.html everytime a new image is generated.

- step 4.0: read the [idea] file, [characters-faces]/index.html, [places]/index.html, plan the video segments plan at [segment-plan]/index.html. each segment should have the start frame image prompt, and the references for that. the references of each segment should include the needed hero unit in the [promotion-sheet]/index.html, the needed character in the [characters-faces]/index.html, the needed involved in the [places]/index.html. each of the video segment aslo have its own unqiue video prompt to be used with the start frame image.

- step 5.0: read the [segment-plan]/index.html, generate the image of each segment, and update the [segment-frame-image]/index.html about image generated.

- step 6.0: read the [segment-plan]/index.html and [segment-frame-image]/index.html, generate the video of each segment, and update the [segment-video]/index.html about video generated.

- step 7.0: generate the lyrics based on [segment-plan]/index.html, sing lyrics the beginning with a happy hook and write it to [lyrics]/index.html and then generate the mp3 song file, thne update the [lyrics]/index.html.

- step 8.0: render overlays using html and css that matches teh brand and write the overlay png images at [overlays]/index.html 

- step 9.0: each video segment is trimmed to be 1.25s, combine all the trimmed video segments generated in [segment-video]/index.html, the [overlays]/index.html and the music generated in [lyrics]/index.html into a final-output.mp4 using ffmepg and write to [final-output]/index.html

# rules

- must always use a unique slug for each generated image, music or generated video so that we can accurately refernce differnt files.
- must write shared temp files inside ./video/_shared/build/_temp/*
- must write temp files related to a video inside ./video/[videoID]/build/_temp/*

# monitor

must monitor the progress and display progress every 10%.
