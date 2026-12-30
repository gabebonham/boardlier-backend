-- CreateEnum
CREATE TYPE "ImageType" AS ENUM ('PNG', 'JPEG', 'WEBP');

-- CreateTable
CREATE TABLE "room_images" (
    "room_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "type" "ImageType" NOT NULL,
    "size_bytes" INTEGER NOT NULL,

    CONSTRAINT "room_images_pkey" PRIMARY KEY ("room_id","key")
);

-- AddForeignKey
ALTER TABLE "room_images" ADD CONSTRAINT "room_images_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
