-- Create BlogDesign table
CREATE TABLE "BlogDesign" (
    "id" TEXT NOT NULL DEFAULT ('des_'::text || uuid_generate_v4()),
    "postId" TEXT NOT NULL,
    "template" TEXT NOT NULL DEFAULT 'single-column',
    "fontFamily" TEXT,
    "fontSize" TEXT,
    "colorScheme" TEXT,
    "columnCount" INTEGER NOT NULL DEFAULT 1,
    "customCss" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlogDesign_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BlogDesign_postId_key" UNIQUE ("postId"),
    CONSTRAINT "BlogDesign_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Add relation column to BlogPost
ALTER TABLE "BlogPost" ADD COLUMN IF NOT EXISTS "designId" TEXT;
