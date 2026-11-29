#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Build.Reporting;
using UnityEngine;
using System.IO;
public static class MatrixBuild {
 [MenuItem("Reality Error/Build WebGL")] public static void Web(){Build(BuildTarget.WebGL,"Builds/WebGL");}
 [MenuItem("Reality Error/Build Android APK")] public static void Android(){EditorUserBuildSettings.buildAppBundle=false;Build(BuildTarget.Android,"Builds/Android/RealityError.apk");}
 static void Build(BuildTarget target,string output){Directory.CreateDirectory("Assets/Scenes");const string scene="Assets/Scenes/Matrix.unity";if(!File.Exists(scene)){var s=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);EditorSceneManager.SaveScene(s,scene);}Directory.CreateDirectory(Path.GetDirectoryName(output));PlayerSettings.productName="Reality Error";PlayerSettings.companyName="Reality Error";PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.FromBuildTargetGroup(BuildPipeline.GetBuildTargetGroup(target)),"com.realityerror.matrix");var report=BuildPipeline.BuildPlayer(new[]{scene},output,target,BuildOptions.None);if(report.summary.result!=BuildResult.Succeeded)throw new System.Exception("Build failed: "+report.summary.result);}
}
#endif
