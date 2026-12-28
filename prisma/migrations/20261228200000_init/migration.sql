-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "RoomStatus" AS ENUM ('WAITING', 'STARTED');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('ACTIVE', 'FINISHED');

-- CreateEnum
CREATE TYPE "ActionType" AS ENUM ('draw', 'flip', 'play', 'disc', 'back', 'give', 'tpick', 'tdisc', 'tflip', 'tclear', 'dpick', 'mix', 'put', 'move', 'rot', 'rm', 'roll', 'time', 'pass', 'field', 'exit', 'msg', 'gfim');

-- CreateTable
CREATE TABLE "guests" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "guests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "status" "RoomStatus" NOT NULL,
    "host_seat_number" INTEGER NOT NULL,
    "is_first_player_random" BOOLEAN NOT NULL,
    "game" JSONB NOT NULL,
    "match_id" UUID,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seats" (
    "room_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "guest_id" UUID NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "seats_pkey" PRIMARY KEY ("room_id","number")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" UUID NOT NULL,
    "room_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "status" "MatchStatus" NOT NULL,
    "state" JSONB NOT NULL,
    "previous_state" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_events" (
    "match_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "seat_number" INTEGER NOT NULL,
    "cid" UUID,
    "type" "ActionType" NOT NULL,
    "undone_seq" INTEGER,
    "turn_number" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "match_events_pkey" PRIMARY KEY ("match_id","seq")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "match_id" UUID NOT NULL,
    "seat_number" INTEGER NOT NULL,
    "target_seat_number" INTEGER,
    "cid" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_read_markers" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "seat_number" INTEGER NOT NULL,
    "last_read_number" INTEGER NOT NULL,

    CONSTRAINT "chat_read_markers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rooms_code_key" ON "rooms"("code");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_match_id_key" ON "rooms"("match_id");

-- CreateIndex
CREATE INDEX "rooms_expires_at_idx" ON "rooms"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "seats_room_id_guest_id_key" ON "seats"("room_id", "guest_id");

-- CreateIndex
CREATE UNIQUE INDEX "matches_room_id_key" ON "matches"("room_id");

-- CreateIndex
CREATE UNIQUE INDEX "match_events_match_id_cid_key" ON "match_events"("match_id", "cid");

-- CreateIndex
CREATE UNIQUE INDEX "chat_messages_number_key" ON "chat_messages"("number");

-- CreateIndex
CREATE INDEX "chat_messages_match_id_number_idx" ON "chat_messages"("match_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "chat_messages_match_id_seat_number_cid_key" ON "chat_messages"("match_id", "seat_number", "cid");

-- CreateIndex
CREATE UNIQUE INDEX "chat_read_markers_match_id_seat_number_key" ON "chat_read_markers"("match_id", "seat_number");

-- AddForeignKey
ALTER TABLE "seats" ADD CONSTRAINT "seats_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
