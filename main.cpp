
/*=====================================================================
   FOOTBALL PENALTY SHOOTOUT GAME USING OPENGL
   Computer Graphics Lab Final Project
   Language : C++   |   Library : OpenGL (legacy) + FreeGLUT
   Everything is drawn with OpenGL primitives - no external files.
=====================================================================*/
#include <GL/glut.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

/*---------------------------------------------------------------------
   CONSTANTS
---------------------------------------------------------------------*/
const int   WIN_W       = 1000;
const int   WIN_H       = 700;
const int   MAX_SHOTS   = 5;
const int   KICK_FRAMES = 38;
const float PI          = 3.14159265358979f;

// goal front frame (the posts) and back frame (the back of the net)
const float GOAL_L = 300, GOAL_R = 700, GOAL_B = 395, GOAL_T = 525;
const float BACK_L = 335, BACK_R = 665, BACK_B = 415, BACK_T = 505;

// shooter and ball placement
const float PLAYER_X = 440, PLAYER_Y = 25, PLAYER_SCALE = 1.2f;
const float BALL_START_X = 500, BALL_START_Y = 212, BALL_R = 14;
const float CONTACT_THETA = 156.0f;   // leg angle when the boot touches the ball
const float CONTACT_SC    = 0.90f;    // leg is foreshortened at contact

enum GameState { STATE_START, STATE_AIMING, STATE_SHOOTING, STATE_RESULT, STATE_GAMEOVER };
enum ShotResult { RES_NONE, RES_GOAL, RES_SAVE, RES_MISS };
enum Target { T_TL = 0, T_TC = 1, T_TR = 2, T_BL = 3, T_BR = 4 };

// where the ball arrives for each of the 5 target zones
const float targetX[5] = { 365, 500, 635, 365, 635 };
const float targetY[5] = { 495, 497, 495, 430, 430 };
const char* targetName[5] = { "TOP LEFT", "TOP CENTER", "TOP RIGHT", "BOTTOM LEFT", "BOTTOM RIGHT" };

// goalkeeper end pose (hip position and body tilt) for each dive
const float keeperHipX[5]  = { 405, 500, 595, 410, 590 };
const float keeperHipY[5]  = { 478, 455, 478, 425, 425 };
const float keeperAngle[5] = {  65,   0, -65,  80, -80 };

// colour palettes used by the crowd
const float seatPal[4][3]  = { {0.80f,0.12f,0.12f}, {0.12f,0.30f,0.80f}, {0.95f,0.75f,0.10f}, {0.90f,0.90f,0.92f} };
const float shirtPal[6][3] = { {0.9f,0.1f,0.1f}, {0.1f,0.3f,0.9f}, {1.0f,0.85f,0.1f}, {1,1,1}, {0.1f,0.7f,0.3f}, {0.9f,0.4f,0.0f} };
const float skinPal[3][3]  = { {0.95f,0.78f,0.62f}, {0.80f,0.58f,0.42f}, {0.55f,0.38f,0.26f} };

/*---------------------------------------------------------------------
   GAME VARIABLES
---------------------------------------------------------------------*/
GameState  gameState = STATE_START;
ShotResult lastResult = RES_NONE;
int selectedTarget = T_TC;      // direction chosen by the player
int keeperDive     = T_TC;      // direction chosen randomly for the keeper
int goals = 0, saves = 0, misses = 0, shots = 0;

// ball
float ballX = BALL_START_X, ballY = BALL_START_Y, ballScale = 1.0f, ballRot = 0.0f;
float ballT = 0.0f;             // flight progress 0..1
float ballTX = 500, ballTY = 497;   // real landing point of the shot
float ballVX = 0, ballVY = 0;   // velocity after the ball reaches the goal
bool  ballLaunched = false;

// goalkeeper
float keeperT = 0.0f;           // dive progress 0..1
bool  keeperDiving = false;

// timing
int kickFrame   = -1;           // -1 = not kicking
int resultTimer = 0;
int frameCount  = 0;

GLuint stadiumList = 0;         // display list for the static background

// confetti for goal celebration
const int NUM_CONFETTI = 90;
struct Confetti { float x, y, vx, vy, rot, vr, r, g, b; };
Confetti confetti[NUM_CONFETTI];
bool confettiActive = false;

/*---------------------------------------------------------------------
   FORWARD DECLARATIONS
---------------------------------------------------------------------*/
void init();
void display();
void reshape(int w, int h);
void drawStadium();
void drawField();
void drawFloodlights();
void drawGoal();
void drawNet();
void drawGoalkeeper();
void drawPlayer();
void drawFootball();
void drawScoreboard();
void drawText(float x, float y, const char* s, void* font);
void drawStartScreen();
void drawGameOverScreen();
void keyboard(unsigned char key, int x, int y);
void specialKeyboard(int key, int x, int y);
void updateAnimation();
void timer(int value);
void shootBall();
void checkResult();
void resetGame();
void nextShot();

/*---------------------------------------------------------------------
   BASIC DRAWING HELPERS (rectangles, circles, lines, text)
---------------------------------------------------------------------*/
float hash2(int a, int b)           // pseudo random number 0..1 (used for the crowd)
{
    float v = sinf(a * 12.9898f + b * 78.233f) * 43758.5453f;
    return v - floorf(v);
}

void drawRect(float x1, float y1, float x2, float y2)
{
    glBegin(GL_QUADS);
    glVertex2f(x1, y1); glVertex2f(x2, y1); glVertex2f(x2, y2); glVertex2f(x1, y2);
    glEnd();
}

void quadVerts(float x1, float y1, float x2, float y2)   // used inside glBegin(GL_QUADS)
{
    glVertex2f(x1, y1); glVertex2f(x2, y1); glVertex2f(x2, y2); glVertex2f(x1, y2);
}

void drawQuad(float x1, float y1, float x2, float y2, float x3, float y3, float x4, float y4)
{
    glBegin(GL_QUADS);
    glVertex2f(x1, y1); glVertex2f(x2, y2); glVertex2f(x3, y3); glVertex2f(x4, y4);
    glEnd();
}

void drawEllipse(float cx, float cy, float rx, float ry)
{
    glBegin(GL_TRIANGLE_FAN);
    glVertex2f(cx, cy);
    for (int i = 0; i <= 36; i++)
    {
        float a = 2.0f * PI * i / 36.0f;
        glVertex2f(cx + rx * cosf(a), cy + ry * sinf(a));
    }
    glEnd();
}

void drawCircle(float cx, float cy, float r) { drawEllipse(cx, cy, r, r); }

void drawEllipseOutline(float cx, float cy, float rx, float ry, float lw)
{
    glLineWidth(lw);
    glBegin(GL_LINE_LOOP);
    for (int i = 0; i < 36; i++)
    {
        float a = 2.0f * PI * i / 36.0f;
        glVertex2f(cx + rx * cosf(a), cy + ry * sinf(a));
    }
    glEnd();
}

void drawLine(float x1, float y1, float x2, float y2, float lw)
{
    glLineWidth(lw);
    glBegin(GL_LINES);
    glVertex2f(x1, y1); glVertex2f(x2, y2);
    glEnd();
}

void drawPolygon(float cx, float cy, float r, int n, float rotDeg)
{
    glBegin(GL_TRIANGLE_FAN);
    glVertex2f(cx, cy);
    for (int i = 0; i <= n; i++)
    {
        float a = (rotDeg + 360.0f * i / n) * PI / 180.0f;
        glVertex2f(cx + r * cosf(a), cy + r * sinf(a));
    }
    glEnd();
}

// ---- text (GLUT bitmap fonts) ----
void drawText(float x, float y, const char* s, void* font)
{
    glRasterPos2f(x, y);
    for (const char* p = s; *p; p++) glutBitmapCharacter(font, *p);
}

void drawTextCentered(float cx, float y, const char* s, void* font)
{
    int w = glutBitmapLength(font, (const unsigned char*)s);
    drawText(cx - w / 2.0f, y, s, font);
}

// bitmap text with a black shadow (better readability)
void drawTextShadow(float cx, float y, const char* s, void* font, float r, float g, float b)
{
    glColor3f(0, 0, 0);
    drawTextCentered(cx + 1, y - 1, s, font);
    glColor3f(r, g, b);
    drawTextCentered(cx, y, s, font);
}

// big title text using the GLUT stroke font (scaled with glScalef)
void drawTitleText(float cx, float y, const char* s, float scale, float lw, float r, float g, float b)
{
    float w = glutStrokeLength(GLUT_STROKE_ROMAN, (const unsigned char*)s) * scale;
    for (int pass = 0; pass < 2; pass++)
    {
        glPushMatrix();
        if (pass == 0) { glTranslatef(cx - w / 2 + 3, y - 3, 0); glColor4f(0, 0, 0, 0.7f); }
        else           { glTranslatef(cx - w / 2, y, 0);         glColor3f(r, g, b); }
        glScalef(scale, scale, 1.0f);                    // SCALING of the text
        glLineWidth(lw);
        for (const char* p = s; *p; p++) glutStrokeCharacter(GLUT_STROKE_ROMAN, *p);
        glPopMatrix();
    }
    glLineWidth(1.0f);
}

/*---------------------------------------------------------------------
   CONFETTI (goal celebration)
---------------------------------------------------------------------*/
void spawnConfetti()
{
    for (int i = 0; i < NUM_CONFETTI; i++)
    {
        confetti[i].x  = (float)(rand() % 1000);
        confetti[i].y  = 700.0f + (float)(rand() % 300);
        confetti[i].vx = ((rand() % 100) / 100.0f - 0.5f) * 2.0f;
        confetti[i].vy = -(2.0f + (rand() % 100) / 100.0f * 3.0f);
        confetti[i].rot = (float)(rand() % 360);
        confetti[i].vr  = ((rand() % 100) - 50) / 5.0f;
        confetti[i].r = 0.4f + (rand() % 60) / 100.0f;
        confetti[i].g = 0.4f + (rand() % 60) / 100.0f;
        confetti[i].b = 0.4f + (rand() % 60) / 100.0f;
    }
    confettiActive = true;
}

void updateConfetti()
{
    if (!confettiActive) return;
    bool any = false;
    for (int i = 0; i < NUM_CONFETTI; i++)
    {
        confetti[i].x   += confetti[i].vx + 0.6f * sinf(confetti[i].rot * 0.05f);
        confetti[i].y   += confetti[i].vy;
        confetti[i].rot += confetti[i].vr;
        if (confetti[i].y > -10) any = true;
    }
    if (!any) confettiActive = false;
}

void drawConfetti()
{
    if (!confettiActive) return;
    for (int i = 0; i < NUM_CONFETTI; i++)
    {
        if (confetti[i].y < -10 || confetti[i].y > 720) continue;
        glPushMatrix();
        glTranslatef(confetti[i].x, confetti[i].y, 0);   // TRANSLATION
        glRotatef(confetti[i].rot, 0, 0, 1);             // ROTATION
        glColor3f(confetti[i].r, confetti[i].g, confetti[i].b);
        drawRect(-4, -2, 4, 2);
        glPopMatrix();
    }
}

/*---------------------------------------------------------------------
   STADIUM : sky, stands with crowd, advertising boards
   (drawn once into a display list in init(), because it is static)
---------------------------------------------------------------------*/
void drawStadium()
{
    // night sky gradient
    glBegin(GL_QUADS);
    glColor3f(0.02f, 0.03f, 0.10f); glVertex2f(0, 700); glVertex2f(1000, 700);
    glColor3f(0.08f, 0.10f, 0.25f); glVertex2f(1000, 480); glVertex2f(0, 480);
    glEnd();

    // stands: 16 rows of seats, each seat may hold a spectator
    glBegin(GL_QUADS);
    for (int r = 0; r < 16; r++)
    {
        float y = 502.0f + r * 12.4f;
        float shade = 0.16f + 0.008f * r;
        glColor3f(shade, shade + 0.01f, shade + 0.04f);          // concrete step
        quadVerts(0, y, 1000, y + 12.4f);

        for (int c = 0; c < 84; c++)
        {
            float x = c * 12.0f;
            int sec = (c / 12 + r / 4) % 4;
            float dim = 0.75f + 0.25f * hash2(c, r + 50);
            glColor3f(seatPal[sec][0] * dim * 0.8f, seatPal[sec][1] * dim * 0.8f, seatPal[sec][2] * dim * 0.8f);
            quadVerts(x + 1, y + 1, x + 11, y + 6);               // the seat

            if (hash2(c, r) > 0.20f)                              // a spectator sits here
            {
                int s = (int)(hash2(c + 100, r) * 6.0f) % 6;
                glColor3f(shirtPal[s][0], shirtPal[s][1], shirtPal[s][2]);
                quadVerts(x + 2.5f, y + 4, x + 9.5f, y + 10);     // body
                int k = (int)(hash2(c, r + 200) * 3.0f) % 3;
                glColor3f(skinPal[k][0], skinPal[k][1], skinPal[k][2]);
                quadVerts(x + 4, y + 10, x + 8, y + 13.5f);       // head
            }
        }
    }
    glEnd();

    // aisles
    glColor4f(0.0f, 0.0f, 0.0f, 0.55f);
    drawRect(245, 502, 255, 700);
    drawRect(495, 502, 505, 700);
    drawRect(745, 502, 755, 700);
    // tier rail
    glColor4f(0.0f, 0.0f, 0.0f, 0.5f);
    drawRect(0, 600, 1000, 603);

    // depth shading: darker towards the roof and near the pitch
    glBegin(GL_QUADS);
    glColor4f(0, 0, 0, 0.0f); glVertex2f(0, 560); glVertex2f(1000, 560);
    glColor4f(0, 0, 0, 0.55f); glVertex2f(1000, 700); glVertex2f(0, 700);
    glEnd();
    glBegin(GL_QUADS);
    glColor4f(0, 0, 0, 0.35f); glVertex2f(0, 502); glVertex2f(1000, 502);
    glColor4f(0, 0, 0, 0.0f);  glVertex2f(1000, 530); glVertex2f(0, 530);
    glEnd();

    // advertising boards along the pitch
    const float adCol[5][3] = { {0.10f,0.30f,0.75f}, {0.80f,0.12f,0.12f}, {0.95f,0.60f,0.05f}, {0.10f,0.55f,0.30f}, {0.45f,0.15f,0.65f} };
    glColor3f(0.05f, 0.05f, 0.07f);
    drawRect(0, 478, 1000, 503);
    for (int i = 0; i < 10; i++)
    {
        glColor3f(adCol[i % 5][0], adCol[i % 5][1], adCol[i % 5][2]);
        drawRect(i * 100 + 3, 481, i * 100 + 97, 500);
        glColor4f(1, 1, 1, 0.25f);
        drawRect(i * 100 + 3, 494, i * 100 + 97, 500);       // glossy top
    }
}

/*---------------------------------------------------------------------
   FLOODLIGHTS (poles, lamp banks, glow and soft light beams)
---------------------------------------------------------------------*/
void drawFloodlights()
{
    float px[2] = { 62.0f, 938.0f };
    for (int i = 0; i < 2; i++)
    {
        float x = px[i];
        // light beam (gradient transparency)
        float dir = (i == 0) ? 1.0f : -1.0f;
        glBegin(GL_QUADS);
        glColor4f(1.0f, 1.0f, 0.85f, 0.16f);
        glVertex2f(x - 30, 625); glVertex2f(x + 30, 625);
        glColor4f(1.0f, 1.0f, 0.85f, 0.0f);
        glVertex2f(x + dir * 480 + 130, 60); glVertex2f(x + dir * 480 - 130, 60);
        glEnd();

        glColor3f(0.35f, 0.35f, 0.40f);                  // pole
        drawRect(x - 4, 470, x + 4, 630);
        glColor3f(0.14f, 0.14f, 0.17f);                  // lamp bank
        drawRect(x - 38, 625, x + 38, 675);
        glColor3f(0.4f, 0.4f, 0.45f);
        drawRect(x - 38, 673, x + 38, 677);
        for (int rr = 0; rr < 3; rr++)                   // 4 x 3 lamps
            for (int c = 0; c < 4; c++)
            {
                glColor3f(1.0f, 1.0f, 0.85f);
                drawCircle(x - 27 + 18 * c, 634 + 16 * rr, 6);
            }
        glColor4f(1.0f, 1.0f, 0.8f, 0.10f);              // glow halos
        drawCircle(x, 650, 90);
        glColor4f(1.0f, 1.0f, 0.8f, 0.07f);
        drawCircle(x, 650, 140);
    }
}

/*---------------------------------------------------------------------
   FIELD : striped grass (perspective), white lines, penalty area
---------------------------------------------------------------------*/
void drawField()
{
    // grass stripes: bands get taller towards the camera -> perspective effect
    float y = 480.0f, h = 16.0f;
    int i = 0;
    while (y > 0.0f)
    {
        float y2 = y - h;
        if (y2 < 0) y2 = 0;
        if (i % 2 == 0) glColor3f(0.10f, 0.50f, 0.14f);
        else            glColor3f(0.15f, 0.60f, 0.19f);
        drawRect(0, y2, 1000, y);
        y = y2; h *= 1.17f; i++;
    }

    // small grass blades for texture
    glLineWidth(1.0f);
    glBegin(GL_LINES);
    for (int n = 0; n < 500; n++)
    {
        float gx = hash2(n, 1) * 1000.0f;
        float gy = hash2(n, 2) * 470.0f;
        float len = 3.0f + (480.0f - gy) * 0.012f;
        if (n % 2 == 0) glColor4f(0.30f, 0.80f, 0.30f, 0.35f);
        else            glColor4f(0.05f, 0.30f, 0.08f, 0.35f);
        glVertex2f(gx, gy); glVertex2f(gx + 1.0f, gy + len);
    }
    glEnd();

    // dark vignette on the left and right edges
    glBegin(GL_QUADS);
    glColor4f(0, 0, 0, 0.35f); glVertex2f(0, 0);    glVertex2f(0, 480);
    glColor4f(0, 0, 0, 0.0f);  glVertex2f(180, 480); glVertex2f(180, 0);
    glColor4f(0, 0, 0, 0.35f); glVertex2f(1000, 0); glVertex2f(1000, 480);
    glColor4f(0, 0, 0, 0.0f);  glVertex2f(820, 480); glVertex2f(820, 0);
    glEnd();

    // white lines
    glColor4f(1, 1, 1, 0.95f);
    drawLine(20, 400, 980, 400, 4);                       // goal line
    drawLine(30, 400, -60, 60, 3);                        // touch lines
    drawLine(970, 400, 1060, 60, 3);
    // goal area (6-yard box)
    drawLine(260, 400, 215, 300, 3);
    drawLine(215, 300, 785, 300, 3);
    drawLine(785, 300, 740, 400, 3);
    // penalty area (18-yard box)
    drawLine(150, 400, 70, 110, 3);
    drawLine(70, 110, 930, 110, 3);
    drawLine(930, 110, 850, 400, 3);
    // penalty arc ("D"): part of an ellipse (perspective circle)
    glLineWidth(3);
    glBegin(GL_LINE_STRIP);
    for (float a = 242.0f; a <= 298.0f; a += 2.0f)
    {
        float r = a * PI / 180.0f;
        glVertex2f(500 + 160 * cosf(r), 198 + 100 * sinf(r));
    }
    glEnd();
    // penalty spot
    glColor3f(1, 1, 1);
    drawEllipse(500, 198, 7, 4);
}

/*---------------------------------------------------------------------
   NET : back, sides, roof and floor with perspective depth
---------------------------------------------------------------------*/
void drawNet()
{
    const int NC = 16, NR = 8, ND = 5;
    int i, k;

    // dark panels so that the goal stands out from the background
    glColor4f(0.04f, 0.07f, 0.09f, 0.80f);
    drawQuad(BACK_L, BACK_B, BACK_R, BACK_B, BACK_R, BACK_T, BACK_L, BACK_T);
    glColor4f(0.07f, 0.10f, 0.14f, 0.60f);
    drawQuad(GOAL_L, GOAL_B, BACK_L, BACK_B, BACK_L, BACK_T, GOAL_L, GOAL_T);
    drawQuad(GOAL_R, GOAL_B, BACK_R, BACK_B, BACK_R, BACK_T, GOAL_R, GOAL_T);
    glColor4f(0.10f, 0.13f, 0.18f, 0.55f);
    drawQuad(GOAL_L, GOAL_T, GOAL_R, GOAL_T, BACK_R, BACK_T, BACK_L, BACK_T);
    glColor4f(0.04f, 0.28f, 0.07f, 0.60f);
    drawQuad(GOAL_L, GOAL_B, GOAL_R, GOAL_B, BACK_R, BACK_B, BACK_L, BACK_B);

    // net mesh: many horizontal and vertical lines
    glColor4f(0.92f, 0.94f, 1.0f, 0.55f);
    glLineWidth(1.0f);
    glBegin(GL_LINES);
    for (i = 0; i <= NC; i++)                                    // back plane (vertical)
    {
        float x = BACK_L + (BACK_R - BACK_L) * i / NC;
        glVertex2f(x, BACK_B); glVertex2f(x, BACK_T);
    }
    for (i = 0; i <= NR; i++)                                    // back plane (horizontal)
    {
        float y = BACK_B + (BACK_T - BACK_B) * i / NR;
        glVertex2f(BACK_L, y); glVertex2f(BACK_R, y);
    }
    for (i = 0; i <= NR; i++)                                    // side nets (depth lines)
    {
        float fy = GOAL_B + (GOAL_T - GOAL_B) * i / NR;
        float by = BACK_B + (BACK_T - BACK_B) * i / NR;
        glVertex2f(GOAL_L, fy); glVertex2f(BACK_L, by);
        glVertex2f(GOAL_R, fy); glVertex2f(BACK_R, by);
    }
    for (k = 1; k < ND; k++)                                     // side nets (verticals)
    {
        float f  = (float)k / ND;
        float xl = GOAL_L + (BACK_L - GOAL_L) * f;
        float xr = GOAL_R + (BACK_R - GOAL_R) * f;
        float yb = GOAL_B + (BACK_B - GOAL_B) * f;
        float yt = GOAL_T + (BACK_T - GOAL_T) * f;
        glVertex2f(xl, yb); glVertex2f(xl, yt);
        glVertex2f(xr, yb); glVertex2f(xr, yt);
    }
    for (i = 0; i <= NC; i++)                                    // roof net (depth lines)
    {
        glVertex2f(GOAL_L + (GOAL_R - GOAL_L) * i / NC, GOAL_T);
        glVertex2f(BACK_L + (BACK_R - BACK_L) * i / NC, BACK_T);
    }
    for (k = 1; k < ND; k++)                                     // roof net (horizontals)
    {
        float f  = (float)k / ND;
        float y  = GOAL_T + (BACK_T - GOAL_T) * f;
        glVertex2f(GOAL_L + (BACK_L - GOAL_L) * f, y);
        glVertex2f(GOAL_R + (BACK_R - GOAL_R) * f, y);
    }
    glEnd();

    // back frame and support bars (gives the 3D look)
    glColor4f(0.85f, 0.85f, 0.88f, 0.9f);
    glLineWidth(2.0f);
    glBegin(GL_LINES);
    glVertex2f(BACK_L, BACK_B); glVertex2f(BACK_L, BACK_T);
    glVertex2f(BACK_L, BACK_T); glVertex2f(BACK_R, BACK_T);
    glVertex2f(BACK_R, BACK_T); glVertex2f(BACK_R, BACK_B);
    glVertex2f(GOAL_L, GOAL_B); glVertex2f(BACK_L, BACK_B);
    glVertex2f(GOAL_R, GOAL_B); glVertex2f(BACK_R, BACK_B);
    glVertex2f(GOAL_L, GOAL_T); glVertex2f(BACK_L, BACK_T);
    glVertex2f(GOAL_R, GOAL_T); glVertex2f(BACK_R, BACK_T);
    glEnd();
}

/*---------------------------------------------------------------------
   GOAL FRAME : white posts and crossbar (drawn in front of the net)
---------------------------------------------------------------------*/
void drawGoal()
{
    glColor3f(0.70f, 0.70f, 0.74f);                              // shaded part
    drawRect(GOAL_L - 5, GOAL_B, GOAL_L + 5, GOAL_T + 5);
    drawRect(GOAL_R - 5, GOAL_B, GOAL_R + 5, GOAL_T + 5);
    drawRect(GOAL_L - 5, GOAL_T - 5, GOAL_R + 5, GOAL_T + 5);
    glColor3f(1, 1, 1);                                          // bright part
    drawRect(GOAL_L - 5, GOAL_B, GOAL_L + 2, GOAL_T + 5);
    drawRect(GOAL_R - 5, GOAL_B, GOAL_R + 2, GOAL_T + 5);
    drawRect(GOAL_L - 5, GOAL_T, GOAL_R + 5, GOAL_T + 5);
    glColor4f(0, 0, 0, 0.25f);                                   // base shadow
    drawEllipse(GOAL_L, GOAL_B - 2, 10, 3);
    drawEllipse(GOAL_R, GOAL_B - 2, 10, 3);
}

/*---------------------------------------------------------------------
   GOALKEEPER
   - Translation : moves the hip to the dive position
   - Rotation    : tilts the body during the dive
   - Scaling     : keeper is drawn at 85% size
---------------------------------------------------------------------*/
void drawGoalkeeper()
{
    float e   = keeperT * keeperT * (3.0f - 2.0f * keeperT);     // smooth-step easing
    int   d   = keeperDive;
    float hx  = 500.0f + (keeperHipX[d] - 500.0f) * e;
    float hy  = 441.0f + (keeperHipY[d] - 441.0f) * e;
    float ang = keeperAngle[d] * e;
    float idle = (gameState == STATE_AIMING || gameState == STATE_START) ? 1.5f * sinf(frameCount * 0.12f) : 0.0f;
    float armA = 38.0f + 130.0f * e;                             // arms rise during the dive
    float spread = 7.0f + 12.0f * e;                             // legs spread during the dive
    int s;

    // ground shadow
    glColor4f(0, 0, 0, 0.28f);
    drawEllipse(hx, 402, 30.0f - 8.0f * e, 6);

    glPushMatrix();
    glTranslatef(hx, hy + idle, 0);          // TRANSLATION
    glRotatef(ang, 0, 0, 1);                 // ROTATION about the hips
    glScalef(0.85f, 0.85f, 1.0f);            // SCALING

    // legs, socks and shoes
    for (s = -1; s <= 1; s += 2)
    {
        glPushMatrix();
        glTranslatef(s * 8.0f, -4, 0);
        glRotatef(s * spread, 0, 0, 1);
        glColor3f(0.93f, 0.74f, 0.60f); drawRect(-5, -26, 5, 0);          // skin
        glColor3f(0.98f, 0.85f, 0.10f); drawRect(-4.5f, -44, 4.5f, -26);  // yellow sock
        glColor3f(0.08f, 0.08f, 0.08f); drawRect(-4.5f, -37, 4.5f, -34);  // sock stripe
        glColor3f(0.05f, 0.05f, 0.05f); drawEllipse(0, -47, 8, 4.5f);     // shoe
        glColor3f(0.9f, 0.9f, 0.9f);    drawEllipse(s * 3.0f, -46, 3, 1.5f);
        glPopMatrix();
    }

    // shorts
    glColor3f(0.08f, 0.08f, 0.10f);
    drawQuad(-18, -22, 18, -22, 17, 8, -17, 8);
    glColor3f(0.98f, 0.85f, 0.10f);
    drawRect(-18, -22, -15, 8);
    drawRect(15, -22, 18, 8);

    // torso (jersey)
    glColor3f(0.98f, 0.85f, 0.10f);
    drawQuad(-16, 6, 16, 6, 21, 46, -21, 46);
    glColor3f(0.08f, 0.08f, 0.10f);
    drawRect(-18, 26, 18, 30);
    drawCircle(9, 38, 3);

    // arms and gloves
    for (s = -1; s <= 1; s += 2)
    {
        glPushMatrix();
        glTranslatef(s * 20.0f, 43, 0);
        glRotatef(s * armA, 0, 0, 1);
        glColor3f(0.98f, 0.85f, 0.10f); drawRect(-4.5f, -30, 4.5f, 3);   // sleeve
        glColor3f(1, 1, 1);             drawRect(-4.5f, -32, 4.5f, -29);  // cuff
        glColor3f(1.0f, 0.45f, 0.05f);  drawCircle(0, -38, 8.5f);         // glove
        drawCircle(-5, -44, 3); drawCircle(0, -46, 3); drawCircle(5, -44, 3);   // fingers
        glColor3f(1.0f, 0.75f, 0.30f);  drawCircle(0, -37, 4);
        glPopMatrix();
    }

    // neck and head
    glColor3f(0.93f, 0.74f, 0.60f);
    drawRect(-4, 46, 4, 53);
    drawCircle(0, 62, 11);
    glColor3f(0.12f, 0.08f, 0.05f);                       // hair (half disc)
    glBegin(GL_TRIANGLE_FAN);
    glVertex2f(0, 64);
    for (int i = 0; i <= 18; i++)
    {
        float a = PI * i / 18.0f;
        glVertex2f(11.5f * cosf(a), 64 + 11.5f * sinf(a));
    }
    glEnd();
    glColor3f(0.1f, 0.1f, 0.1f);                          // face
    drawCircle(-4, 61, 1.6f);
    drawCircle(4, 61, 1.6f);
    drawLine(-3, 56, 3, 56, 1.5f);

    glPopMatrix();
}

/*---------------------------------------------------------------------
   SHOOTER : kick animation pose
   theta = rotation angle of the kicking leg, sc = length scale (foreshortening)
---------------------------------------------------------------------*/
void getKickPose(float &theta, float &sc)
{
    int f = kickFrame;
    if (f < 0) { theta = 0; sc = 1; return; }
    if (f < 10)                                   // wind-up: leg swings back
    {
        float t = f / 10.0f;
        theta = -35.0f * t; sc = 1.0f;
    }
    else if (f < 14)                              // strike: leg swings to the ball
    {
        float t = (f - 10) / 4.0f;
        theta = -35.0f + (CONTACT_THETA + 35.0f) * t;
        sc = 1.0f - (1.0f - CONTACT_SC) * t;
    }
    else if (f < 20)                              // follow-through
    {
        float t = (f - 14) / 6.0f;
        theta = CONTACT_THETA + 14.0f * t; sc = CONTACT_SC;
    }
    else                                          // return to standing
    {
        float t = (f - 20) / (float)(KICK_FRAMES - 20);
        theta = (CONTACT_THETA + 14.0f) * (1.0f - t);
        sc = CONTACT_SC + (1.0f - CONTACT_SC) * t;
    }
}

void drawPlayerLeg(float hipX, float angle, float yscale)
{
    glPushMatrix();
    glTranslatef(hipX, 80, 0);                    // move to the hip joint
    glRotatef(angle, 0, 0, 1);                    // ROTATION of the leg
    glScalef(1.0f, yscale, 1.0f);                 // SCALING (leg looks shorter when swung away)
    glColor3f(0.93f, 0.74f, 0.60f); drawRect(-5, -30, 5, 0);            // skin
    glColor3f(0.85f, 0.10f, 0.12f); drawRect(-4.5f, -70, 4.5f, -30);    // red sock
    glColor3f(1, 1, 1);             drawRect(-4.5f, -46, 4.5f, -42);    // white band
    glColor3f(0.05f, 0.05f, 0.05f); drawQuad(-5.5f, -69, 5.5f, -69, 7.5f, -80, -7.5f, -80);   // boot
    glColor3f(1.0f, 0.6f, 0.0f);    drawRect(-3, -78, 3, -75);          // heel accent
    glPopMatrix();
}

void drawPlayerArm(float shoulderX, float angle)
{
    glPushMatrix();
    glTranslatef(shoulderX, 120, 0);
    glRotatef(angle, 0, 0, 1);
    glColor3f(0.85f, 0.10f, 0.12f); drawRect(-4.5f, -18, 4.5f, 3);      // sleeve
    glColor3f(0.93f, 0.74f, 0.60f); drawRect(-4, -36, 4, -18);          // forearm
    drawCircle(0, -39, 4.5f);                                           // hand
    glPopMatrix();
}

/*---------------------------------------------------------------------
   SHOOTER : seen from behind (red jersey with number 10)
---------------------------------------------------------------------*/
void drawPlayer()
{
    float theta, sc;
    getKickPose(theta, sc);
    float k = 0.0f;
    if (kickFrame >= 0) k = sinf(PI * kickFrame / (float)KICK_FRAMES);
    float bob = (gameState == STATE_AIMING) ? 1.5f * sinf(frameCount * 0.08f) : 0.0f;

    glPushMatrix();
    glTranslatef(PLAYER_X, PLAYER_Y + bob, 0);            // TRANSLATION
    glScalef(PLAYER_SCALE, PLAYER_SCALE, 1.0f);           // SCALING

    glColor4f(0, 0, 0, 0.3f);                             // shadow
    drawEllipse(0, 0, 34, 7);

    drawPlayerLeg(10, theta, sc);                         // kicking leg (behind the body)
    drawPlayerLeg(-10, -2, 1.0f);                         // standing leg

    glColor3f(1, 1, 1);                                   // shorts
    drawQuad(-18, 62, 18, 62, 17, 88, -17, 88);
    glColor3f(0.35f, 0.35f, 0.40f);
    drawRect(-0.8f, 62, 0.8f, 72);

    glColor3f(0.85f, 0.10f, 0.12f);                       // jersey
    drawQuad(-17, 84, 17, 84, 23, 124, -23, 124);
    glColor3f(1, 1, 1);
    drawRect(-17, 84, 17, 88);                            // hem trim
    drawText(-10, 100, "10", GLUT_BITMAP_HELVETICA_18);   // shirt number

    drawPlayerArm(-23, -(12.0f + 35.0f * k));             // arms swing outwards when kicking
    drawPlayerArm(23, 12.0f + 35.0f * k);

    glColor3f(0.93f, 0.74f, 0.60f);                       // neck
    drawRect(-5, 124, 5, 132);
    drawCircle(0, 142, 13);                               // head
    glColor3f(0.15f, 0.09f, 0.05f);
    drawCircle(0, 145, 12.5f);                            // hair (back of the head)
    glColor3f(0.93f, 0.74f, 0.60f);
    drawCircle(-13, 140, 3);                              // ears
    drawCircle(13, 140, 3);

    glPopMatrix();
}

/*---------------------------------------------------------------------
   FOOTBALL : white ball with black pentagons
---------------------------------------------------------------------*/
void drawFootballAt(float x, float y, float scale, float rot)
{
    const float R = BALL_R;
    glPushMatrix();
    glTranslatef(x, y, 0);                    // TRANSLATION : ball position
    glScalef(scale, scale, 1.0f);             // SCALING     : perspective (far = smaller)
    glRotatef(rot, 0, 0, 1);                  // ROTATION    : spin of the ball

    glColor3f(0.78f, 0.78f, 0.82f); drawCircle(0, 0, R);              // shaded rim
    glColor3f(1, 1, 1);             drawCircle(-1.0f, 1.0f, R - 1.8f); // lit surface

    glColor3f(0.08f, 0.08f, 0.08f);
    drawPolygon(0, 0, R * 0.36f, 5, 90);                              // centre pentagon
    for (int i = 0; i < 5; i++)
    {
        float a  = (90.0f + 72.0f * i) * PI / 180.0f;
        float a2 = a + 36.0f * PI / 180.0f;                           // patch between seams
        float a3 = a - 36.0f * PI / 180.0f;
        float px = R * 0.62f * cosf(a), py = R * 0.62f * sinf(a);
        glColor3f(0.08f, 0.08f, 0.08f);
        drawLine(R * 0.36f * cosf(a), R * 0.36f * sinf(a), px, py, 1.3f);   // seam
        drawLine(px, py, R * 0.80f * cosf(a2), R * 0.80f * sinf(a2), 1.3f);
        drawLine(px, py, R * 0.80f * cosf(a3), R * 0.80f * sinf(a3), 1.3f);
        drawPolygon(R * 0.80f * cosf(a2), R * 0.80f * sinf(a2), R * 0.19f, 5, a2 * 180.0f / PI);
    }
    glColor3f(0.25f, 0.25f, 0.28f);
    drawEllipseOutline(0, 0, R, R, 1.5f);
    glPopMatrix();
}

void drawFootball()
{
    if (ballY < 430)                                      // ground shadow (only on the pitch)
    {
        glColor4f(0, 0, 0, 0.3f);
        drawEllipse(ballX, ballY - BALL_R * ballScale - 3, 14 * ballScale, 4 * ballScale);
    }
    drawFootballAt(ballX, ballY, ballScale, ballRot);
}

/*---------------------------------------------------------------------
   AIM INDICATOR : rings on all 5 zones, selected zone highlighted
---------------------------------------------------------------------*/
void drawAimIndicator()
{
    int i;
    for (i = 0; i < 5; i++)                               // faint zone rings
    {
        glColor4f(1, 1, 1, 0.30f);
        drawEllipseOutline(targetX[i], targetY[i], 18, 18, 2);
    }

    float tx = targetX[selectedTarget], ty = targetY[selectedTarget];
    float pulse = 1.0f + 0.15f * sinf(frameCount * 0.2f);
    glColor4f(1.0f, 0.85f, 0.1f, 0.35f);
    drawCircle(tx, ty, 22 * pulse);
    glColor3f(1.0f, 0.2f, 0.1f);
    drawEllipseOutline(tx, ty, 22 * pulse, 22 * pulse, 3);
    drawLine(tx - 32, ty, tx - 12, ty, 3);                // crosshair
    drawLine(tx + 12, ty, tx + 32, ty, 3);
    drawLine(tx, ty - 32, tx, ty - 12, 3);
    drawLine(tx, ty + 12, tx, ty + 32, 3);

    // dashed arrow from the ball to the target
    float sx = BALL_START_X, sy = BALL_START_Y + 22;
    float dx = tx - sx, dy = ty - sy;
    float len = sqrtf(dx * dx + dy * dy);
    dx /= len; dy /= len;
    float tipX = tx - dx * 28, tipY = ty - dy * 28;
    glEnable(GL_LINE_STIPPLE);
    glLineStipple(2, 0x00FF);
    glColor4f(1.0f, 1.0f, 0.2f, 0.95f);
    drawLine(sx, sy, tipX, tipY, 2.5f);
    glDisable(GL_LINE_STIPPLE);
    float bx = tipX - dx * 16, by = tipY - dy * 16;       // arrow head
    glBegin(GL_TRIANGLES);
    glVertex2f(tipX, tipY);
    glVertex2f(bx - dy * 8, by + dx * 8);
    glVertex2f(bx + dy * 8, by - dx * 8);
    glEnd();
}

/*---------------------------------------------------------------------
   SCOREBOARD (top of the screen)
---------------------------------------------------------------------*/
void drawScoreboard()
{
    float x1 = 110, x2 = 890, y1 = 628, y2 = 696;
    char buf[32];

    glColor4f(0, 0, 0, 0.45f);                            // drop shadow
    drawRect(x1 + 4, y1 - 4, x2 + 4, y2 - 4);
    glBegin(GL_QUADS);                                    // gradient panel
    glColor3f(0.03f, 0.06f, 0.18f); glVertex2f(x1, y1); glVertex2f(x2, y1);
    glColor3f(0.10f, 0.16f, 0.40f); glVertex2f(x2, y2); glVertex2f(x1, y2);
    glEnd();
    glColor4f(1, 1, 1, 0.07f);                            // glossy highlight
    drawRect(x1, (y1 + y2) / 2, x2, y2);

    glColor3f(1.0f, 0.82f, 0.2f);                         // gold border
    glLineWidth(3);
    glBegin(GL_LINE_LOOP);
    glVertex2f(x1, y1); glVertex2f(x2, y1); glVertex2f(x2, y2); glVertex2f(x1, y2);
    glEnd();

    float colX[7] = { 110, 330, 442, 554, 666, 778, 890 };
    const char* heads[6] = { "PLAYER", "GOALS", "SAVES", "MISSES", "TOTAL SHOTS", "GOAL %" };
    int i;
    for (i = 1; i < 6; i++)                               // separators
    {
        glColor4f(1.0f, 0.82f, 0.2f, 0.5f);
        drawLine(colX[i], y1 + 6, colX[i], y2 - 6, 2);
    }
    for (i = 0; i < 6; i++)                               // column titles
    {
        glColor3f(0.75f, 0.85f, 1.0f);
        drawTextCentered((colX[i] + colX[i + 1]) / 2, 678, heads[i], GLUT_BITMAP_HELVETICA_12);
    }

    int pct = (shots > 0) ? (goals * 100 / shots) : 0;
    float cx;

    cx = (colX[0] + colX[1]) / 2;
    drawTextShadow(cx, 645, "PLAYER 1", GLUT_BITMAP_TIMES_ROMAN_24, 1.0f, 0.85f, 0.3f);
    sprintf(buf, "%d", goals);
    drawTextShadow((colX[1] + colX[2]) / 2, 645, buf, GLUT_BITMAP_TIMES_ROMAN_24, 0.3f, 1.0f, 0.4f);
    sprintf(buf, "%d", saves);
    drawTextShadow((colX[2] + colX[3]) / 2, 645, buf, GLUT_BITMAP_TIMES_ROMAN_24, 1.0f, 0.65f, 0.2f);
    sprintf(buf, "%d", misses);
    drawTextShadow((colX[3] + colX[4]) / 2, 645, buf, GLUT_BITMAP_TIMES_ROMAN_24, 1.0f, 0.35f, 0.35f);
    sprintf(buf, "%d / %d", shots, MAX_SHOTS);
    drawTextShadow((colX[4] + colX[5]) / 2, 645, buf, GLUT_BITMAP_TIMES_ROMAN_24, 1, 1, 1);
    sprintf(buf, "%d%%", pct);
    drawTextShadow((colX[5] + colX[6]) / 2, 645, buf, GLUT_BITMAP_TIMES_ROMAN_24, 0.6f, 0.9f, 1.0f);
}

/*---------------------------------------------------------------------
   MESSAGE BANNER : SELECT YOUR DIRECTION / SHOOT! / GOAL! / SAVED! / MISS!
---------------------------------------------------------------------*/
void drawMessage()
{
    const char* title = "";
    char sub[96];
    float r = 1, g = 1, b = 1, scale = 0.26f;
    sub[0] = 0;

    if (gameState == STATE_AIMING)
    {
        title = "SELECT YOUR DIRECTION";
        sprintf(sub, "TARGET: %s    -    PRESS SPACE TO SHOOT", targetName[selectedTarget]);
    }
    else if (gameState == STATE_SHOOTING)
    {
        title = "SHOOT!"; r = 1.0f; g = 1.0f; b = 0.2f; scale = 0.34f;
        sprintf(sub, "SHOT %d OF %d", shots + 1, MAX_SHOTS);
    }
    else if (gameState == STATE_RESULT)
    {
        scale = 0.34f * (1.0f + 0.06f * sinf(frameCount * 0.25f));
        if (lastResult == RES_GOAL)      { title = "GOAL!";  r = 0.2f;  g = 1.0f;  b = 0.3f;  sprintf(sub, "WHAT A STRIKE!"); }
        else if (lastResult == RES_SAVE) { title = "SAVED!"; r = 1.0f;  g = 0.6f;  b = 0.1f;  sprintf(sub, "THE KEEPER GUESSED RIGHT!"); }
        else                             { title = "MISS!";  r = 1.0f;  g = 0.25f; b = 0.25f; sprintf(sub, "THE BALL WENT OFF TARGET!"); }
    }
    else return;

    glColor4f(0.0f, 0.0f, 0.05f, 0.65f);                  // banner background
    drawRect(250, 548, 750, 622);
    glColor3f(r, g, b);                                   // banner border
    glLineWidth(3);
    glBegin(GL_LINE_LOOP);
    glVertex2f(250, 548); glVertex2f(750, 548); glVertex2f(750, 622); glVertex2f(250, 622);
    glEnd();

    drawTitleText(500, 583, title, scale, 3.0f, r, g, b);
    glColor3f(1, 1, 1);
    drawTextCentered(500, 558, sub, GLUT_BITMAP_HELVETICA_12);
}

void drawControlsBar()
{
    glColor4f(0, 0, 0, 0.55f);
    drawRect(0, 0, 1000, 24);
    glColor3f(1, 1, 1);
    drawTextCentered(500, 8, "Q/W/E: Top Left/Center/Right   A/D: Bottom Left/Right   ARROWS: Aim   SPACE: Shoot   ENTER: Next   R: Restart   ESC: Exit",
                     GLUT_BITMAP_HELVETICA_12);
}

/*---------------------------------------------------------------------
   SCENE (everything except the HUD)
   Layering: background -> goal net -> keeper -> goal frame -> aim -> ball -> player
---------------------------------------------------------------------*/
void drawGameScene()
{
    glCallList(stadiumList);                              // stadium + field + floodlights

    // advertising board texts (bitmap text cannot be stored in a display list)
    const char* ads[10] = { "OPENGL", "FREEGLUT", "C++", "CG LAB", "GOAL!", "SPORT", "OPENGL", "GLUT", "C++", "CG LAB" };
    glColor3f(1, 1, 1);
    for (int i = 0; i < 10; i++)
        drawTextCentered(i * 100 + 50, 486, ads[i], GLUT_BITMAP_HELVETICA_12);

    drawNet();
    drawGoalkeeper();
    drawGoal();
    if (gameState == STATE_AIMING) drawAimIndicator();
    drawFootball();
    drawPlayer();
    drawConfetti();
}

/*---------------------------------------------------------------------
   START SCREEN
---------------------------------------------------------------------*/
void drawStartScreen()
{
    drawGameScene();
    glColor4f(0.0f, 0.0f, 0.05f, 0.62f);
    drawRect(0, 0, WIN_W, WIN_H);

    drawTitleText(500, 560, "FOOTBALL", 0.75f, 5, 1.0f, 0.82f, 0.2f);
    drawTitleText(500, 480, "PENALTY SHOOTOUT", 0.5f, 4, 1, 1, 1);
    glColor3f(0.8f, 0.9f, 1.0f);
    drawTextCentered(500, 445, "A 2D Computer Graphics Project  -  C++ / OpenGL / FreeGLUT", GLUT_BITMAP_HELVETICA_18);

    drawFootballAt(130, 520, 2.6f, frameCount * 3.0f);    // rotating decorative balls
    drawFootballAt(870, 520, 2.6f, -frameCount * 3.0f);

    glColor4f(0.0f, 0.0f, 0.08f, 0.75f);                  // controls panel
    drawRect(230, 150, 770, 410);
    glColor3f(1.0f, 0.82f, 0.2f);
    glLineWidth(3);
    glBegin(GL_LINE_LOOP);
    glVertex2f(230, 150); glVertex2f(770, 150); glVertex2f(770, 410); glVertex2f(230, 410);
    glEnd();
    drawTextCentered(500, 385, "- CONTROLS -", GLUT_BITMAP_TIMES_ROMAN_24);

    const char* keys[7]  = { "Q / W / E", "A / D", "ARROW KEYS", "SPACE", "ENTER", "R", "ESC" };
    const char* descs[7] = { "Aim: Top Left / Top Center / Top Right", "Aim: Bottom Left / Bottom Right",
                             "Move the aiming target", "Kick the ball (shoot)", "Start game / next shot",
                             "Restart the game", "Exit" };
    for (int i = 0; i < 7; i++)
    {
        glColor3f(1.0f, 0.85f, 0.3f); drawText(260, 350 - 30 * i, keys[i], GLUT_BITMAP_HELVETICA_18);
        glColor3f(1, 1, 1);           drawText(410, 350 - 30 * i, descs[i], GLUT_BITMAP_HELVETICA_18);
    }

    glColor3f(0.8f, 1.0f, 0.8f);
    drawTextCentered(500, 118, "5 PENALTIES PER ROUND  -  BEAT THE GOALKEEPER!", GLUT_BITMAP_HELVETICA_18);
    if ((frameCount / 25) % 2 == 0)
        drawTextShadow(500, 78, "PRESS ENTER TO START", GLUT_BITMAP_TIMES_ROMAN_24, 1.0f, 1.0f, 0.3f);
}

/*---------------------------------------------------------------------
   GAME OVER SCREEN
---------------------------------------------------------------------*/
void drawGameOverScreen()
{
    char buf[64];
    int pct = (shots > 0) ? (goals * 100 / shots) : 0;

    glColor4f(0, 0, 0.05f, 0.65f);
    drawRect(0, 0, WIN_W, WIN_H);

    glBegin(GL_QUADS);                                    // panel
    glColor3f(0.04f, 0.08f, 0.22f); glVertex2f(250, 140); glVertex2f(750, 140);
    glColor3f(0.12f, 0.20f, 0.45f); glVertex2f(750, 560); glVertex2f(250, 560);
    glEnd();
    glColor3f(1.0f, 0.82f, 0.2f);
    glLineWidth(4);
    glBegin(GL_LINE_LOOP);
    glVertex2f(250, 140); glVertex2f(750, 140); glVertex2f(750, 560); glVertex2f(250, 560);
    glEnd();

    drawTitleText(500, 500, "FULL TIME", 0.45f, 4, 1.0f, 0.82f, 0.2f);
    drawTextCentered(500, 465, "FINAL RESULT", GLUT_BITMAP_HELVETICA_18);

    sprintf(buf, "TOTAL GOALS  :  %d", goals);
    drawTextShadow(500, 420, buf, GLUT_BITMAP_TIMES_ROMAN_24, 0.3f, 1.0f, 0.4f);
    sprintf(buf, "TOTAL SAVES  :  %d", saves);
    drawTextShadow(500, 385, buf, GLUT_BITMAP_TIMES_ROMAN_24, 1.0f, 0.65f, 0.2f);
    sprintf(buf, "TOTAL MISSES  :  %d", misses);
    drawTextShadow(500, 350, buf, GLUT_BITMAP_TIMES_ROMAN_24, 1.0f, 0.4f, 0.4f);
    sprintf(buf, "FINAL SCORE  :  %d / %d   (%d%%)", goals, MAX_SHOTS, pct);
    drawTextShadow(500, 305, buf, GLUT_BITMAP_TIMES_ROMAN_24, 1, 1, 1);

    if (goals >= 4)
        drawTitleText(500, 225, "YOU WIN!", 0.45f, 4, 0.3f, 1.0f, 0.4f);
    else if (goals >= 2)
        drawTitleText(500, 225, "GOOD PERFORMANCE", 0.3f, 3, 1.0f, 0.9f, 0.3f);
    else
        drawTitleText(500, 225, "TRY AGAIN", 0.45f, 4, 1.0f, 0.3f, 0.3f);

    if ((frameCount / 25) % 2 == 0)
        drawTextShadow(500, 170, "PRESS R TO RESTART", GLUT_BITMAP_TIMES_ROMAN_24, 1.0f, 1.0f, 0.3f);
}

/*---------------------------------------------------------------------
   GAME LOGIC
---------------------------------------------------------------------*/
void resetBall()
{
    ballX = BALL_START_X; ballY = BALL_START_Y;
    ballScale = 1.0f; ballRot = 0.0f; ballT = 0.0f;
    ballVX = 0; ballVY = 0;
    ballLaunched = false;
}

// prepare the next penalty (or finish the game after 5 shots)
void nextShot()
{
    resetBall();
    keeperT = 0.0f;
    keeperDiving = false;
    kickFrame = -1;
    lastResult = RES_NONE;
    resultTimer = 0;
    if (shots >= MAX_SHOTS) gameState = STATE_GAMEOVER;
    else                    gameState = STATE_AIMING;
}

// restart the whole game
void resetGame()
{
    goals = 0; saves = 0; misses = 0; shots = 0;
    selectedTarget = T_TC;
    confettiActive = false;
    nextShot();
}

// called when SPACE is pressed
void shootBall()
{
    if (gameState != STATE_AIMING) return;               // cannot shoot twice at the same time

    ballTX = targetX[selectedTarget];
    ballTY = targetY[selectedTarget];

    // sometimes the shot is inaccurate: it goes wide or over the bar
    int roll = rand() % 100;
    if (roll < 14)
    {
        if (selectedTarget == T_TC || rand() % 2 == 0) ballTY = GOAL_T + 45;                    // over the bar
        else ballTX += (ballTX < 500.0f) ? -125.0f : 125.0f;                                    // wide of the post
    }

    keeperDive = rand() % 5;                             // keeper chooses randomly
    keeperT = 0.0f;
    keeperDiving = false;
    ballT = 0.0f;
    ballLaunched = false;
    kickFrame = 0;                                       // start the kick animation
    gameState = STATE_SHOOTING;
}

/*  COLLISION / GOAL DETECTION
    1) ball outside the goal rectangle       -> MISS
    2) keeper zone == ball zone              -> SAVE
    3) otherwise                             -> GOAL                   */
void checkResult()
{
    bool inFrame = (ballTX > GOAL_L + 5 && ballTX < GOAL_R - 5 &&
                    ballTY > GOAL_B + 5 && ballTY < GOAL_T - 5);

    float dx = (ballTX - BALL_START_X) * 0.022f;
    float dy = (ballTY - BALL_START_Y) * 0.022f;

    if (!inFrame)
    {
        lastResult = RES_MISS; misses++;
        ballVX = dx; ballVY = dy;                        // ball keeps flying away
    }
    else if (keeperDive == selectedTarget)
    {
        lastResult = RES_SAVE; saves++;
        float dir = (ballTX < 500.0f) ? -1.0f : 1.0f;    // ball is deflected away
        if (selectedTarget == T_TC) dir = (rand() % 2) ? 1.0f : -1.0f;
        ballVX = dir * (2.5f + (rand() % 100) / 100.0f * 1.5f);
        ballVY = 3.0f;
    }
    else
    {
        lastResult = RES_GOAL; goals++;
        ballVX = dx * 0.35f; ballVY = dy * 0.35f;        // ball slows down in the net
        spawnConfetti();
    }
    shots++;
    resultTimer = 0;
    gameState = STATE_RESULT;
}

/*---------------------------------------------------------------------
   ANIMATION UPDATE (called every 16 ms by the timer)
---------------------------------------------------------------------*/
void updateAnimation()
{
    frameCount++;
    updateConfetti();

    if (kickFrame >= 0)                                  // advance the kick animation
    {
        kickFrame++;
        if (kickFrame >= KICK_FRAMES) kickFrame = -1;
    }

    if (gameState == STATE_SHOOTING)
    {
        if (!ballLaunched && kickFrame >= 14)            // boot touches the ball
        {
            ballLaunched = true;
            keeperDiving = true;
        }
        if (ballLaunched)
        {
            ballT += 0.022f;                             // ANIMATION: parameter t from 0 to 1
            if (ballT > 1.0f) ballT = 1.0f;
            // linear interpolation + small arc (lofted ball)
            ballX = BALL_START_X + (ballTX - BALL_START_X) * ballT;
            ballY = BALL_START_Y + (ballTY - BALL_START_Y) * ballT + 35.0f * sinf(PI * ballT);
            ballScale = 1.0f - 0.45f * ballT;            // SCALING: perspective
            ballRot += 18.0f;                            // ROTATION: spin
            if (ballT >= 1.0f) checkResult();
        }
        if (keeperDiving && keeperT < 1.0f)
        {
            keeperT += 0.025f;
            if (keeperT > 1.0f) keeperT = 1.0f;
        }
    }
    else if (gameState == STATE_RESULT)
    {
        resultTimer++;

        // keeper finishes the dive, then walks back to the centre
        if (resultTimer <= 70)
        {
            if (keeperDiving && keeperT < 1.0f) { keeperT += 0.025f; if (keeperT > 1.0f) keeperT = 1.0f; }
        }
        else if (keeperT > 0.0f)
        {
            keeperT -= 0.03f;
            if (keeperT < 0.0f) keeperT = 0.0f;
        }

        // ball movement after reaching the goal area
        if (lastResult == RES_GOAL)                      // ball rolls into the net and drops
        {
            ballVX *= 0.94f; ballVY = ballVY * 0.94f - 0.12f;
            ballX += ballVX; ballY += ballVY;
            if (ballY < 420.0f) ballY = 420.0f;
            if (ballX < BACK_L + 12) ballX = BACK_L + 12;
            if (ballX > BACK_R - 12) ballX = BACK_R - 12;
            if (ballScale > 0.45f) ballScale -= 0.002f;
            ballRot += 4.0f;
        }
        else if (lastResult == RES_SAVE)                 // ball bounces off the keeper's gloves
        {
            ballVY -= 0.18f;
            ballX += ballVX; ballY += ballVY;
            if (ballY < 405.0f) { ballY = 405.0f; ballVY = 0; ballVX *= 0.9f; }
            ballRot += 10.0f;
        }
        else                                             // MISS: keeps flying
        {
            ballX += ballVX; ballY += ballVY;
            if (ballScale > 0.25f) ballScale -= 0.004f;
            ballRot += 12.0f;
        }

        if (resultTimer >= 135) nextShot();              // automatically continue
    }
}

void timer(int value)
{
    updateAnimation();
    glutPostRedisplay();                                 // ask GLUT to redraw
    glutTimerFunc(16, timer, 0);                         // ~60 frames per second
}

/*---------------------------------------------------------------------
   KEYBOARD INTERACTION
---------------------------------------------------------------------*/
void setTarget(int t)
{
    if (gameState == STATE_AIMING) selectedTarget = t;
}

void keyboard(unsigned char key, int x, int y)
{
    if (key >= 'A' && key <= 'Z') key = key - 'A' + 'a';

    switch (key)
    {
    case 27: exit(0); break;                             // ESC
    case 13:                                             // ENTER
        if (gameState == STATE_START)       resetGame();
        else if (gameState == STATE_GAMEOVER) resetGame();
        else if (gameState == STATE_RESULT && resultTimer >= 105) nextShot();
        break;
    case 'r': resetGame(); break;                        // restart
    case ' ': shootBall(); break;                        // shoot
    case 'q': setTarget(T_TL); break;
    case 'w': setTarget(T_TC); break;
    case 'e': setTarget(T_TR); break;
    case 'a': setTarget(T_BL); break;
    case 'd': setTarget(T_BR); break;
    }
    glutPostRedisplay();
}

void specialKeyboard(int key, int x, int y)
{
    if (gameState != STATE_AIMING) return;

    switch (key)
    {
    case GLUT_KEY_LEFT:
        if (selectedTarget == T_TC) selectedTarget = T_TL;
        else if (selectedTarget == T_TR) selectedTarget = T_TC;
        else if (selectedTarget == T_BR) selectedTarget = T_BL;
        break;
    case GLUT_KEY_RIGHT:
        if (selectedTarget == T_TL) selectedTarget = T_TC;
        else if (selectedTarget == T_TC) selectedTarget = T_TR;
        else if (selectedTarget == T_BL) selectedTarget = T_BR;
        break;
    case GLUT_KEY_UP:
        if (selectedTarget == T_BL) selectedTarget = T_TL;
        else if (selectedTarget == T_BR) selectedTarget = T_TR;
        else selectedTarget = T_TC;
        break;
    case GLUT_KEY_DOWN:
        if (selectedTarget == T_TR) selectedTarget = T_BR;
        else if (selectedTarget == T_TL || selectedTarget == T_TC) selectedTarget = T_BL;
        break;
    }
    glutPostRedisplay();
}

/*---------------------------------------------------------------------
   DISPLAY / RESHAPE / INIT
---------------------------------------------------------------------*/
void display()
{
    glClear(GL_COLOR_BUFFER_BIT);
    glLoadIdentity();

    if (gameState == STATE_START)
    {
        drawStartScreen();
    }
    else
    {
        drawGameScene();
        drawScoreboard();
        drawMessage();
        drawControlsBar();
        if (gameState == STATE_GAMEOVER) drawGameOverScreen();
    }
    glutSwapBuffers();                                   // double buffering
}

// keeps the 1000 x 700 picture undistorted when the window is resized
void reshape(int w, int h)
{
    if (h == 0) h = 1;
    float aspect = (float)WIN_W / (float)WIN_H;
    int vw = w, vh = (int)(w / aspect);
    if (vh > h) { vh = h; vw = (int)(h * aspect); }
    glViewport((w - vw) / 2, (h - vh) / 2, vw, vh);

    glMatrixMode(GL_PROJECTION);
    glLoadIdentity();
    glOrtho(0, WIN_W, 0, WIN_H, -1, 1);                  // orthographic 2D projection
    glMatrixMode(GL_MODELVIEW);
    glLoadIdentity();
}

void init()
{
    glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);   // transparency
    glEnable(GL_LINE_SMOOTH);
    glHint(GL_LINE_SMOOTH_HINT, GL_NICEST);

    srand((unsigned int)time(NULL));

    // the stadium never changes, so it is compiled once into a display list
    stadiumList = glGenLists(1);
    glNewList(stadiumList, GL_COMPILE);
    drawStadium();
    drawField();
    drawFloodlights();
    glEndList();

    resetBall();
}

int main(int argc, char** argv)
{
    glutInit(&argc, argv);
    glutInitDisplayMode(GLUT_DOUBLE | GLUT_RGB);
    glutInitWindowSize(WIN_W, WIN_H);
    glutInitWindowPosition(100, 40);
    glutCreateWindow("Football Penalty Shootout Game Using OpenGL");

    init();

    glutDisplayFunc(display);
    glutReshapeFunc(reshape);
    glutKeyboardFunc(keyboard);
    glutSpecialFunc(specialKeyboard);
    glutTimerFunc(16, timer, 0);

    glutMainLoop();
    return 0;
}
