# NIGHTFALL — Asset Licenses

## سجل الأصول

| الأصل | المصدر | الترخيص | النسبة | التعديلات |
|---|---|---|---|---|
| اللاعب الإجرائي | كود أصلي داخل `src/game/systems/CharacterRigSystem.ts` | لا يوجد ملف LICENSE في جذر المستودع؛ لم يُتحقق من ترخيص إعادة توزيع كود المشروع | لا يوجد أصل خارجي | أجزاء PlayCanvas primitives وخامات منشأة وقت التشغيل |
| THE STALKER الإجرائي | كود أصلي داخل `src/game/systems/CharacterRigSystem.ts` | لا يوجد ملف LICENSE في جذر المستودع؛ لم يُتحقق من ترخيص إعادة توزيع كود المشروع | لا يوجد أصل خارجي | هيئة منخفضة المضلع، ألوان وملابس ممزقة وتأثير عينين مرتبط بالحالة |
| بقية بيئة المستشفى | `src/game/scenes/GrayboxLevel.ts` | لا يوجد ملف LICENSE في جذر المستودع؛ لم يُتحقق من ترخيص إعادة توزيع كود المشروع | لا يوجد أصل فني خارجي مسجل لهذه الإضافة | مجسمات وخامات PlayCanvas إجرائية |
| الأصوات الحالية | `src/game/systems/SoundscapeSystem.ts` | لا يوجد ملف LICENSE في جذر المستودع؛ لم يُتحقق من ترخيص إعادة توزيع كود المشروع | لا توجد ملفات عينات خارجية لهذه الإضافة | نغمات وضوضاء Web Audio |

| مجسمات الوحوش الستة (GLB) | توليد برمجي داخل `scripts/generate-monsters-glb.py` و`monster_kit.py` و`monster_rig.py` | كود أصلي داخل المستودع؛ لا ملف LICENSE في الجذر بعد | لا يوجد أصل خارجي | هندسة وربط عظمي وحركة وخامة PNG مولّدة بالكود |
| أصوات الوحوش الستة | `src/game/systems/MonsterVoices.ts` | كود أصلي داخل المستودع | لا توجد ملفات عينات | مذبذبات وضوضاء ومرشحات Web Audio وقت التشغيل |
| خامات أسطح المستشفى: Painted Plaster 017، Tiles 107، Concrete 034، Metal 032 (1K JPG) | ambientCG: [PaintedPlaster017](https://ambientcg.com/a/PaintedPlaster017)، [Tiles107](https://ambientcg.com/a/Tiles107)، [Concrete034](https://ambientcg.com/a/Concrete034)، [Metal032](https://ambientcg.com/a/Metal032) | CC0 1.0 Universal — تم التحقق من صفحة الترخيص: https://ambientcg.com/license | غير مطلوبة، لكن المصدر مسجل هنا | خفضت إلى 1K، عكست خريطة الخشونة إلى خريطة لمعان لأن PlayCanvas يضرب اللمعان، واستخدمت خريطة المعدن الأصلية للمعدن |

## ضوابط الاستيراد

لا تُسجل أصولًا من Poly Haven أو ambientCG أو Kenney أو OpenGameArt أو Sketchfab أو Freesound قبل تنزيل الأصل والتحقق من صفحة ترخيصه وشروط النسبة وإعادة التوزيع. الأصول الخارجية الوحيدة في هذه الإضافة هي مجموعات ambientCG الأربع أعلاه (CC0 1.0، تم التحقق من صفحة الترخيص)، وهي الآن ضمن `public/textures`، إضافة إلى مجسمات الوحوش المولّدة داخل المستودع. لا توجد ملفات GLB أو تسجيلات صوتية خارجية.
