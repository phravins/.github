 ![Jumbo Banner](public/jumbo-banner.png)

# Jumbo Birthday Surprise

A birthday surprise you open in the browser. Jumbo the elephant pops out of a gift, brings flowers, carries in the cake with the whole family, helps you cut it, and reads you a birthday message. Everything is real-time 3D and made to be tapped, on phones first.

## Versions

- **Version 2** (this version): the whole story in 3D, with a 3D Jumbo sculpted to match the original artwork.
- **Version 1**: the original app, with 2D Jumbo pictures and a 3D gift and cake.

## Features

- **3D Jumbo**: wrinkled skin, soft ears, glossy eyes and a trunk that never quite stops moving. He walks, hops, waves, dances, blinks and laughs.
- **Six scenes**: the gift, the bouquet meadow, the family on stage, cake cutting, the birthday message and the finale.
- **Interactive cake**: tap to blow out the candles and cut a real slice.
- **Sound**: birthday piano plus little sound effects, with one button to turn it all off.
- **Smooth on phones**: small compressed models, detail that depends on the device, and a resolution that lowers itself if frames get slow. Works upright and sideways.
- **2D version**: if a device cannot show 3D, the same story plays with the original artwork.
- **Reduced motion**: calmer movement for people who ask their device for it.

## Technologies Used

- **React** and **TypeScript**
- **Three.js / React Three Fiber** for the 3D scenes
- **GSAP** for the animation timelines
- **Vite** to develop and build
- **Tailwind CSS** and **Radix UI** (the ready-made components in `src/components/ui`)

## Project Structure

- **src/App.tsx**: the page: text, buttons, music and which scene is showing. The birthday name and message are in the scene 5 block here.
- **src/three/director.ts**: what happens in each scene, and when. Start here to change timing, moves or camera framing.
- **src/three/jumbo**: Jumbo's skin, eyes and body movement.
- **src/three/props**: the gift, cake, flowers and party things, all built in code.
- **src/three**: the sets, lights, camera and confetti.
- **src/audio**: the sound effects.
- **src/components/Fallback2D.tsx**: the 2D version.
- **public/models**: the finished Jumbo models.
- **tools/jumbo-model**: the scripts that sculpt those models. You only need them to change Jumbo's shape.

While developing, add `?scene=4` to the address to jump straight to a scene (1 to 6).

### Changing Jumbo's shape

This needs Python 3.11+ and Node.

```bash
pip install numpy scipy scikit-image fast-simplification xatlas pillow
```

```bash
python tools/jumbo-model/build.py
```

```bash
tools/jumbo-model/optimise.sh
```

## Getting Started

Follow these steps to run the project locally:

1.  **Install Dependencies**
    ```bash
    npm install
    ```

2.  **Start Development Server**
    ```bash
    npm run dev
    ```

3.  **Lint Code**
    ```bash
    npm run lint
    ```

4.  **Build for Production**
    ```bash
    npm run build
    ```

## Publishing

Every push to `main` builds the app and publishes it to GitHub Pages, using `.github/workflows/pages.yml`.

In the repository settings, **Pages > Build and deployment > Source** must be set to **GitHub Actions**. With "Deploy from a branch", GitHub publishes the source code without building it, and visitors only see the loading screen.

## Credits

Made by Jumbo
-------------
(Note: Jumbo  is a subuser of phravins repository)
--------------------------------------------------

