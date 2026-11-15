SELECT table_name, column_name, column_default 
FROM information_schema.columns 
WHERE table_schema='public' 
  AND column_name='updatedAt' 
  AND table_name IN ('BlogPost','BlogContentBlock','BlogSeoMeta','BlogDesign','BlogCategory','BlogTag','FAQ','Testimonial','SiteSetting','ContentItem')
ORDER BY table_name;
