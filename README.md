# Sobremesa

Juego web multijugador de mesa para 2 a 8 jugadores. Cada ronda es un minijuego y el que pierde deja un dedo en **La Cortadora**. Gana el último que sigue sentado.

## Cómo se juega

1. Uno entra al juego, pone su nombre y toca **Crear sala**.
2. Les pasa el link (o el código de 4 letras) a los demás.
3. Los lugares vacíos se pueden llenar con bots.
4. El anfitrión toca **Empezar**.

**Practicar contra bots** no necesita conexión con nadie.

### Minijuegos

- **Piedra, papel o tijera a 7:** pierde el que peor le va contra todos.
- **El Picoteador:** tocá apenas la luz se pone roja. Si te adelantás o no tocás, perdés.
- **El Botón Gallina:** mantené apretado. Pierde el que suelta primero, pero si explota con vos apretando, perdés vos.

### Gestos

Teclas `1`–`0`, `Q`, `E`, `R`, `T`, `Y`, `U`, o el botón de la mano. Arrastrá la pantalla para mirar alrededor: el gesto va dirigido al jugador que tengas en la mira. Cada gesto necesita ciertos dedos: sin el mayor no hay fuck you.

## Técnica

- Three.js (desde CDN), sin paso de build: es HTML + módulos JS.
- Multijugador P2P con [PeerJS](https://peerjs.com): el navegador del anfitrión es el servidor. No hay que pagar ni mantener un servidor.
- La Cortadora se arma con `tools/cortadora.py` en Blender (`python3 tools/cortadora.py assets` con el módulo `bpy`) y se exporta a `assets/cortadora.glb`.
- Sonidos sintetizados con WebAudio. Texturas generadas en el navegador.

## Créditos de modelos

- Personajes: [Ultimate Animated Character Pack](https://quaternius.com) de Quaternius, CC0 (dominio público), en `assets/chars/`.
- Mano: modelo `generic-hand` de [WebXR Input Profiles](https://github.com/immersive-web/webxr-input-profiles), licencia MIT (`assets/LICENSE-hand-MIT.txt`).
- La Cortadora: modelada para este juego con `tools/cortadora.py`.

## Limitaciones conocidas

- Si el anfitrión se va, se termina la partida.
- Algunas redes muy cerradas (corporativas) pueden bloquear la conexión P2P.
