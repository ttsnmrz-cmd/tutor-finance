BEGIN;
ALTER TABLE public.student_appearance
 DROP CONSTRAINT student_appearance_wallpaper_check,
 ADD CONSTRAINT student_appearance_wallpaper_check CHECK (wallpaper IN (
  'default','automatic','cars','space','animals','gaming',
  'wallpaper-cars','wallpaper-space','wallpaper-animals','wallpaper-gaming',
  'wallpaper-city-light','wallpaper-luxury-light','wallpaper-gaming-light',
  'wallpaper-blue-dark','wallpaper-blue-light','wallpaper-lavender-ribbons','wallpaper-misty-lavender'
 )) NOT VALID;
ALTER TABLE public.student_appearance VALIDATE CONSTRAINT student_appearance_wallpaper_check;
COMMIT;
