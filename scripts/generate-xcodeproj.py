#!/usr/bin/env python3
"""Generate DailyTrainingManager.xcodeproj from ios/ sources."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IOS = ROOT / "ios"
PROJECT_NAME = "DailyTrainingManager"
PROJECT_DIR = IOS / f"{PROJECT_NAME}.xcodeproj"
PBXPROJ = PROJECT_DIR / "project.pbxproj"

APP_SOURCES = sorted((IOS / PROJECT_NAME).rglob("*.swift"))
APP_RESOURCES = [IOS / PROJECT_NAME / "Resources" / "SeedCatalog.json"]
APP_ASSET_CATALOGS = sorted((IOS / PROJECT_NAME / "Resources").glob("*.xcassets"))
TEST_SOURCES = sorted((IOS / f"{PROJECT_NAME}Tests").rglob("*.swift")) if (IOS / f"{PROJECT_NAME}Tests").exists() else []


def uid(key: str) -> str:
    return hashlib.md5(f"daily-training:{key}".encode()).hexdigest()[:24].upper()


def ref_id(path: Path) -> str:
    return uid(f"ref:{path.relative_to(IOS)}")


def build_id(path: Path, phase: str) -> str:
    return uid(f"build:{phase}:{path.relative_to(IOS)}")


def pbx_file_ref(path: Path, typ: str) -> str:
    rid = ref_id(path)
    if path.is_relative_to(IOS / PROJECT_NAME):
        rel = path.relative_to(IOS / PROJECT_NAME).as_posix()
    elif path.is_relative_to(IOS / f"{PROJECT_NAME}Tests"):
        rel = path.relative_to(IOS / f"{PROJECT_NAME}Tests").as_posix()
    else:
        rel = path.relative_to(IOS).as_posix()
    name = path.name
    if typ == "source":
        return f"\t\t{rid} /* {name} */ = {{isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = \"{rel}\"; sourceTree = \"<group>\"; }};"
    if typ == "resource":
        return f"\t\t{rid} /* {name} */ = {{isa = PBXFileReference; lastKnownFileType = text.json; path = \"{rel}\"; sourceTree = \"<group>\"; }};"
    if typ == "plist":
        return f"\t\t{rid} /* {name} */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = \"{rel}\"; sourceTree = \"<group>\"; }};"
    if typ == "assetcatalog":
        return f"\t\t{rid} /* {name} */ = {{isa = PBXFileReference; lastKnownFileType = folder.assetcatalog; path = \"{rel}\"; sourceTree = \"<group>\"; }};"
    raise ValueError(typ)


def main() -> None:
    plist = IOS / PROJECT_NAME / "Info.plist"
    all_sources = APP_SOURCES + TEST_SOURCES

    file_refs: list[str] = []
    build_files_sources: list[str] = []
    build_files_resources: list[str] = []
    app_source_phase: list[str] = []
    test_source_phase: list[str] = []
    resource_phase: list[str] = []

    for path in APP_SOURCES:
        file_refs.append(pbx_file_ref(path, "source"))
        bid = build_id(path, "app-src")
        rid = ref_id(path)
        build_files_sources.append(f"\t\t{bid} /* {path.name} in Sources */ = {{isa = PBXBuildFile; fileRef = {rid} /* {path.name} */; }};")
        app_source_phase.append(f"\t\t\t\t{bid} /* {path.name} in Sources */,")

    for path in TEST_SOURCES:
        file_refs.append(pbx_file_ref(path, "source"))
        bid = build_id(path, "test-src")
        rid = ref_id(path)
        build_files_sources.append(f"\t\t{bid} /* {path.name} in Sources */ = {{isa = PBXBuildFile; fileRef = {rid} /* {path.name} */; }};")
        test_source_phase.append(f"\t\t\t\t{bid} /* {path.name} in Sources */,")

    for path in APP_RESOURCES:
        file_refs.append(pbx_file_ref(path, "resource"))
        bid = build_id(path, "resource")
        rid = ref_id(path)
        build_files_resources.append(f"\t\t{bid} /* {path.name} in Resources */ = {{isa = PBXBuildFile; fileRef = {rid} /* {path.name} */; }};")
        resource_phase.append(f"\t\t\t\t{bid} /* {path.name} in Resources */,")

    for path in APP_ASSET_CATALOGS:
        rel = path.relative_to(IOS / PROJECT_NAME / "Resources").as_posix()
        rid = ref_id(path)
        bid = build_id(path, "assetcatalog")
        file_refs.append(
            f"\t\t{rid} /* {path.name} */ = {{isa = PBXFileReference; lastKnownFileType = folder.assetcatalog; path = \"{rel}\"; sourceTree = \"<group>\"; }};"
        )
        build_files_resources.append(
            f"\t\t{bid} /* {path.name} in Resources */ = {{isa = PBXBuildFile; fileRef = {rid} /* {path.name} */; }};"
        )
        resource_phase.append(f"\t\t\t\t{bid} /* {path.name} in Resources */,")

    file_refs.append(pbx_file_ref(plist, "plist"))
    plist_rid = ref_id(plist)

    app_target = uid("target:app")
    test_target = uid("target:test")
    project_id = uid("project")
    app_product = uid("product:app")
    test_product = uid("product:test")
    app_sources_phase = uid("phase:app-sources")
    app_resources_phase = uid("phase:app-resources")
    test_sources_phase = uid("phase:test-sources")
    app_frameworks_phase = uid("phase:app-frameworks")
    test_frameworks_phase = uid("phase:test-frameworks")
    main_group = uid("group:main")
    products_group = uid("group:products")
    app_group = uid("group:app")
    test_group = uid("group:test")
    config_list_project = uid("config-list:project")
    config_list_app = uid("config-list:app")
    config_list_test = uid("config-list:test")
    debug_project = uid("config:debug-project")
    release_project = uid("config:release-project")
    debug_app = uid("config:debug-app")
    release_app = uid("config:release-app")
    debug_test = uid("config:debug-test")
    release_test = uid("config:release-test")

    app_children = "\n".join(f"\t\t\t\t{ref_id(p)} /* {p.name} */," for p in APP_SOURCES)
    resource_children = "\n".join(
        [*(f"\t\t\t\t{ref_id(p)} /* {p.name} */," for p in APP_RESOURCES),
         *(f"\t\t\t\t{ref_id(p)} /* {p.name} */," for p in APP_ASSET_CATALOGS)]
    )
    test_children = "\n".join(f"\t\t\t\t{ref_id(p)} /* {p.name} */," for p in TEST_SOURCES)

    test_target_section = ""
    test_target_deps = ""
    targets_section = f"""\
\t\t{app_target} /* {PROJECT_NAME} */ = {{
\t\t\tisa = PBXNativeTarget;
\t\t\tbuildConfigurationList = {config_list_app} /* Build configuration list for PBXNativeTarget "{PROJECT_NAME}" */;
\t\t\tbuildPhases = (
\t\t\t\t{app_sources_phase} /* Sources */,
\t\t\t\t{app_frameworks_phase} /* Frameworks */,
\t\t\t\t{app_resources_phase} /* Resources */,
\t\t\t);
\t\t\tbuildRules = (
\t\t\t);
\t\t\tdependencies = (
\t\t\t);
\t\t\tname = {PROJECT_NAME};
\t\t\tproductName = {PROJECT_NAME};
\t\t\tproductReference = {app_product} /* {PROJECT_NAME}.app */;
\t\t\tproductType = "com.apple.product-type.application";
\t\t}};"""

    if TEST_SOURCES:
        test_target_section = f"""
\t\t{test_target} /* {PROJECT_NAME}Tests */ = {{
\t\t\tisa = PBXNativeTarget;
\t\t\tbuildConfigurationList = {config_list_test} /* Build configuration list for PBXNativeTarget "{PROJECT_NAME}Tests" */;
\t\t\tbuildPhases = (
\t\t\t\t{test_sources_phase} /* Sources */,
\t\t\t\t{test_frameworks_phase} /* Frameworks */,
\t\t\t);
\t\t\tbuildRules = (
\t\t\t);
\t\t\tdependencies = (
\t\t\t\t{uid('dep:test-app')} /* PBXTargetDependency */,
\t\t\t);
\t\t\tname = {PROJECT_NAME}Tests;
\t\t\tproductName = {PROJECT_NAME}Tests;
\t\t\tproductReference = {test_product} /* {PROJECT_NAME}Tests.xctest */;
\t\t\tproductType = "com.apple.product-type.bundle.unit-test";
\t\t}};"""
        test_target_deps = f"""
\t\t{uid('dep:test-app')} /* PBXTargetDependency */ = {{
\t\t\tisa = PBXTargetDependency;
\t\t\ttarget = {app_target} /* {PROJECT_NAME} */;
\t\t\ttargetProxy = {uid('proxy:test-app')} /* PBXContainerItemProxy */;
\t\t}};
\t\t{uid('proxy:test-app')} /* PBXContainerItemProxy */ = {{
\t\t\tisa = PBXContainerItemProxy;
\t\t\tcontainerPortal = {project_id} /* Project object */;
\t\t\tproxyType = 1;
\t\t\tremoteGlobalIDString = {app_target};
\t\t\tremoteInfo = {PROJECT_NAME};
\t\t}};"""
        test_sources_phase_block = f"""
\t\t{test_sources_phase} /* Sources */ = {{
\t\t\tisa = PBXSourcesBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
{chr(10).join(test_source_phase)}
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t}};"""
        test_frameworks_phase_block = f"""
\t\t{test_frameworks_phase} /* Frameworks */ = {{
\t\t\tisa = PBXFrameworksBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t}};"""
        test_group_block = f"""
\t\t{test_group} /* {PROJECT_NAME}Tests */ = {{
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
{test_children}
\t\t\t);
\t\t\tpath = {PROJECT_NAME}Tests;
\t\t\tsourceTree = "<group>";
\t\t}};"""
        test_config_list = f"""
\t\t{config_list_test} /* Build configuration list for PBXNativeTarget "{PROJECT_NAME}Tests" */ = {{
\t\t\tisa = XCConfigurationList;
\t\t\tbuildConfigurations = (
\t\t\t\t{debug_test} /* Debug */,
\t\t\t\t{release_test} /* Release */,
\t\t\t);
\t\t\tdefaultConfigurationIsVisible = 0;
\t\t\tdefaultConfigurationName = Release;
\t\t}};"""
        test_build_configs = f"""
\t\t{debug_test} /* Debug */ = {{
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {{
\t\t\t\tBUNDLE_LOADER = "$(TEST_HOST)";
\t\t\t\tCODE_SIGN_STYLE = Automatic;
\t\t\t\tCURRENT_PROJECT_VERSION = 1;
\t\t\t\tGENERATE_INFOPLIST_FILE = YES;
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 17.0;
\t\t\t\tMARKETING_VERSION = 1.0;
\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.dailytraining.managerTests;
\t\t\t\tPRODUCT_NAME = "$(TARGET_NAME)";
\t\t\t\tSWIFT_VERSION = 5.9;
\t\t\t\tTARGETED_DEVICE_FAMILY = "1,2";
\t\t\t\tTEST_HOST = "$(BUILT_PRODUCTS_DIR)/{PROJECT_NAME}.app/$(BUNDLE_EXECUTABLE_FOLDER_PATH)/{PROJECT_NAME}";
\t\t\t}};
\t\t\tname = Debug;
\t\t}};
\t\t{release_test} /* Release */ = {{
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {{
\t\t\t\tBUNDLE_LOADER = "$(TEST_HOST)";
\t\t\t\tCODE_SIGN_STYLE = Automatic;
\t\t\t\tCURRENT_PROJECT_VERSION = 1;
\t\t\t\tGENERATE_INFOPLIST_FILE = YES;
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 17.0;
\t\t\t\tMARKETING_VERSION = 1.0;
\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.dailytraining.managerTests;
\t\t\t\tPRODUCT_NAME = "$(TARGET_NAME)";
\t\t\t\tSWIFT_VERSION = 5.9;
\t\t\t\tTARGETED_DEVICE_FAMILY = "1,2";
\t\t\t\tTEST_HOST = "$(BUILT_PRODUCTS_DIR)/{PROJECT_NAME}.app/$(BUNDLE_EXECUTABLE_FOLDER_PATH)/{PROJECT_NAME}";
\t\t\t}};
\t\t\tname = Release;
\t\t}};"""
        targets_list = f"{app_target} /* {PROJECT_NAME} */,\n\t\t\t\t{test_target} /* {PROJECT_NAME}Tests */,"
        target_attributes = f"""
\t\t\t\t{app_target} = {{
\t\t\t\t\tCreatedOnToolsVersion = 16.0;
\t\t\t\t}};
\t\t\t\t{test_target} = {{
\t\t\t\t\tCreatedOnToolsVersion = 16.0;
\t\t\t\t\tTestTargetID = {app_target};
\t\t\t\t}};"""
        main_group_children = f"""
\t\t\t\t{app_group} /* {PROJECT_NAME} */,
\t\t\t\t{test_group} /* {PROJECT_NAME}Tests */,"""
        scheme_targets = f"{app_target},{test_target}"
    else:
        test_sources_phase_block = ""
        test_frameworks_phase_block = ""
        test_group_block = ""
        test_config_list = ""
        test_build_configs = ""
        targets_list = f"{app_target} /* {PROJECT_NAME} */,"
        target_attributes = f"""
\t\t\t\t{app_target} = {{
\t\t\t\t\tCreatedOnToolsVersion = 16.0;
\t\t\t\t}};"""
        main_group_children = f"""
\t\t\t\t{app_group} /* {PROJECT_NAME} */,"""
        scheme_targets = app_target

    content = f"""// !$*UTF8*$!
{{
\tarchiveVersion = 1;
\tclasses = {{
\t}};
\tobjectVersion = 56;
\tobjects = {{

/* Begin PBXBuildFile section */
{chr(10).join(build_files_sources)}
{chr(10).join(build_files_resources)}
/* End PBXBuildFile section */

/* Begin PBXFileReference section */
{chr(10).join(file_refs)}
\t\t{app_product} /* {PROJECT_NAME}.app */ = {{isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = "{PROJECT_NAME}.app"; sourceTree = BUILT_PRODUCTS_DIR; }};
\t\t{test_product} /* {PROJECT_NAME}Tests.xctest */ = {{isa = PBXFileReference; explicitFileType = wrapper.cfbundle; includeInIndex = 0; path = "{PROJECT_NAME}Tests.xctest"; sourceTree = BUILT_PRODUCTS_DIR; }};
/* End PBXFileReference section */

/* Begin PBXFrameworksBuildPhase section */
\t\t{app_frameworks_phase} /* Frameworks */ = {{
\t\t\tisa = PBXFrameworksBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t}};
{test_frameworks_phase_block}
/* End PBXFrameworksBuildPhase section */

/* Begin PBXGroup section */
\t\t{main_group} = {{
\t\t\tisa = PBXGroup;
\t\t\tchildren = ({main_group_children}
\t\t\t\t{products_group} /* Products */,
\t\t\t);
\t\t\tsourceTree = "<group>";
\t\t}};
\t\t{app_group} /* {PROJECT_NAME} */ = {{
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
{app_children}
\t\t\t\t{plist_rid} /* Info.plist */,
{resource_children}
\t\t\t);
\t\t\tpath = {PROJECT_NAME};
\t\t\tsourceTree = "<group>";
\t\t}};
{test_group_block}
\t\t{products_group} /* Products */ = {{
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
\t\t\t\t{app_product} /* {PROJECT_NAME}.app */,
\t\t\t\t{test_product} /* {PROJECT_NAME}Tests.xctest */,
\t\t\t);
\t\t\tname = Products;
\t\t\tsourceTree = "<group>";
\t\t}};
/* End PBXGroup section */

/* Begin PBXNativeTarget section */
{targets_section}{test_target_section}
/* End PBXNativeTarget section */

/* Begin PBXProject section */
\t\t{project_id} /* Project object */ = {{
\t\t\tisa = PBXProject;
\t\t\tattributes = {{
\t\t\t\tBuildIndependentTargetsInParallel = 1;
\t\t\t\tLastSwiftUpdateCheck = 1600;
\t\t\t\tLastUpgradeCheck = 1600;
\t\t\t\tTargetAttributes = {{{target_attributes}
\t\t\t\t}};
\t\t\t}};
\t\t\tbuildConfigurationList = {config_list_project} /* Build configuration list for PBXProject "{PROJECT_NAME}" */;
\t\t\tcompatibilityVersion = "Xcode 14.0";
\t\t\tdevelopmentRegion = "zh-Hans";
\t\t\thasScannedForEncodings = 0;
\t\t\tknownRegions = (
\t\t\t\ten,
\t\t\t\t"zh-Hans",
\t\t\t\tBase,
\t\t\t);
\t\t\tmainGroup = {main_group};
\t\t\tproductRefGroup = {products_group} /* Products */;
\t\t\tprojectDirPath = "";
\t\t\tprojectRoot = "";
\t\t\ttargets = (
\t\t\t\t{targets_list}
\t\t\t);
\t\t}};
/* End PBXProject section */

/* Begin PBXResourcesBuildPhase section */
\t\t{app_resources_phase} /* Resources */ = {{
\t\t\tisa = PBXResourcesBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
{chr(10).join(resource_phase)}
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t}};
/* End PBXResourcesBuildPhase section */

/* Begin PBXSourcesBuildPhase section */
\t\t{app_sources_phase} /* Sources */ = {{
\t\t\tisa = PBXSourcesBuildPhase;
\t\t\tbuildActionMask = 2147483647;
\t\t\tfiles = (
{chr(10).join(app_source_phase)}
\t\t\t);
\t\t\trunOnlyForDeploymentPostprocessing = 0;
\t\t}};
{test_sources_phase_block}
/* End PBXSourcesBuildPhase section */
{test_target_deps}

/* Begin XCBuildConfiguration section */
\t\t{debug_project} /* Debug */ = {{
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {{
\t\t\t\tALWAYS_SEARCH_USER_PATHS = NO;
\t\t\t\tCLANG_ENABLE_MODULES = YES;
\t\t\t\tCLANG_ENABLE_OBJC_ARC = YES;
\t\t\t\tCOPY_PHASE_STRIP = NO;
\t\t\t\tDEBUG_INFORMATION_FORMAT = dwarf;
\t\t\t\tENABLE_TESTABILITY = YES;
\t\t\t\tGCC_OPTIMIZATION_LEVEL = 0;
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 17.0;
\t\t\t\tONLY_ACTIVE_ARCH = YES;
\t\t\t\tSDKROOT = iphoneos;
\t\t\t\tSWIFT_ACTIVE_COMPILATION_CONDITIONS = DEBUG;
\t\t\t\tSWIFT_OPTIMIZATION_LEVEL = "-Onone";
\t\t\t}};
\t\t\tname = Debug;
\t\t}};
\t\t{release_project} /* Release */ = {{
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {{
\t\t\t\tALWAYS_SEARCH_USER_PATHS = NO;
\t\t\t\tCLANG_ENABLE_MODULES = YES;
\t\t\t\tCLANG_ENABLE_OBJC_ARC = YES;
\t\t\t\tCOPY_PHASE_STRIP = NO;
\t\t\t\tDEBUG_INFORMATION_FORMAT = "dwarf-with-dsym";
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 17.0;
\t\t\t\tSDKROOT = iphoneos;
\t\t\t\tSWIFT_COMPILATION_MODE = wholemodule;
\t\t\t\tVALIDATE_PRODUCT = YES;
\t\t\t}};
\t\t\tname = Release;
\t\t}};
\t\t{debug_app} /* Debug */ = {{
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {{
\t\t\t\tASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;
\t\t\t\tASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME = AccentColor;
\t\t\t\tCODE_SIGN_STYLE = Automatic;
\t\t\t\tCURRENT_PROJECT_VERSION = 1;
\t\t\t\tGENERATE_INFOPLIST_FILE = NO;
\t\t\t\tINFOPLIST_FILE = {PROJECT_NAME}/Info.plist;
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 17.0;
\t\t\t\tMARKETING_VERSION = 1.0.0;
\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.dailytraining.manager;
\t\t\t\tPRODUCT_NAME = "$(TARGET_NAME)";
\t\t\t\tSWIFT_VERSION = 5.9;
\t\t\t\tTARGETED_DEVICE_FAMILY = "1,2";
\t\t\t}};
\t\t\tname = Debug;
\t\t}};
\t\t{release_app} /* Release */ = {{
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {{
\t\t\t\tASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;
\t\t\t\tASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME = AccentColor;
\t\t\t\tCODE_SIGN_STYLE = Automatic;
\t\t\t\tCURRENT_PROJECT_VERSION = 1;
\t\t\t\tGENERATE_INFOPLIST_FILE = NO;
\t\t\t\tINFOPLIST_FILE = {PROJECT_NAME}/Info.plist;
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 17.0;
\t\t\t\tMARKETING_VERSION = 1.0.0;
\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.dailytraining.manager;
\t\t\t\tPRODUCT_NAME = "$(TARGET_NAME)";
\t\t\t\tSWIFT_VERSION = 5.9;
\t\t\t\tTARGETED_DEVICE_FAMILY = "1,2";
\t\t\t}};
\t\t\tname = Release;
\t\t}};
{test_build_configs}
/* End XCBuildConfiguration section */

/* Begin XCConfigurationList section */
\t\t{config_list_project} /* Build configuration list for PBXProject "{PROJECT_NAME}" */ = {{
\t\t\tisa = XCConfigurationList;
\t\t\tbuildConfigurations = (
\t\t\t\t{debug_project} /* Debug */,
\t\t\t\t{release_project} /* Release */,
\t\t\t);
\t\t\tdefaultConfigurationIsVisible = 0;
\t\t\tdefaultConfigurationName = Release;
\t\t}};
\t\t{config_list_app} /* Build configuration list for PBXNativeTarget "{PROJECT_NAME}" */ = {{
\t\t\tisa = XCConfigurationList;
\t\t\tbuildConfigurations = (
\t\t\t\t{debug_app} /* Debug */,
\t\t\t\t{release_app} /* Release */,
\t\t\t);
\t\t\tdefaultConfigurationIsVisible = 0;
\t\t\tdefaultConfigurationName = Release;
\t\t}};
{test_config_list}
/* End XCConfigurationList section */
\t}};
\trootObject = {project_id} /* Project object */;
}}
"""
    PROJECT_DIR.mkdir(parents=True, exist_ok=True)
    PBXPROJ.write_text(content, encoding="utf-8")

    scheme_dir = PROJECT_DIR / "xcshareddata" / "xcschemes"
    scheme_dir.mkdir(parents=True, exist_ok=True)
    testable = ""
    if TEST_SOURCES:
        testable = f"""
   <Testables>
      <TestableReference
         skipped = "NO"
         parallelizable = "YES">
         <BuildableReference
            BuildableIdentifier = "primary"
            BlueprintIdentifier = "{test_target}"
            BuildableName = "{PROJECT_NAME}Tests.xctest"
            BlueprintName = "{PROJECT_NAME}Tests"
            ReferencedContainer = "container:{PROJECT_NAME}.xcodeproj">
         </BuildableReference>
      </TestableReference>
   </Testables>"""
    scheme = f"""<?xml version="1.0" encoding="UTF-8"?>
<Scheme
   LastUpgradeVersion = "1600"
   version = "1.7">
   <BuildAction
      parallelizeBuildables = "YES"
      buildImplicitDependencies = "YES">
      <BuildActionEntries>
         <BuildActionEntry
            buildForTesting = "YES"
            buildForRunning = "YES"
            buildForProfiling = "YES"
            buildForArchiving = "YES"
            buildForAnalyzing = "YES">
            <BuildableReference
               BuildableIdentifier = "primary"
               BlueprintIdentifier = "{app_target}"
               BuildableName = "{PROJECT_NAME}.app"
               BlueprintName = "{PROJECT_NAME}"
               ReferencedContainer = "container:{PROJECT_NAME}.xcodeproj">
            </BuildableReference>
         </BuildActionEntry>
      </BuildActionEntries>
   </BuildAction>
   <TestAction
      buildConfiguration = "Debug"
      selectedDebuggerIdentifier = "Xcode.DebuggerFoundation.Debugger.LLDB"
      selectedLauncherIdentifier = "Xcode.DebuggerFoundation.Launcher.LLDB"
      shouldUseLaunchSchemeArgsEnv = "YES">{testable}
   </TestAction>
   <LaunchAction
      buildConfiguration = "Debug"
      selectedDebuggerIdentifier = "Xcode.DebuggerFoundation.Debugger.LLDB"
      selectedLauncherIdentifier = "Xcode.DebuggerFoundation.Launcher.LLDB"
      launchStyle = "0"
      useCustomWorkingDirectory = "NO"
      ignoresPersistentStateOnLaunch = "NO"
      debugDocumentVersioning = "YES"
      debugServiceExtension = "internal"
      allowLocationSimulation = "YES">
      <BuildableProductRunnable
         runnableDebuggingMode = "0">
         <BuildableReference
            BuildableIdentifier = "primary"
            BlueprintIdentifier = "{app_target}"
            BuildableName = "{PROJECT_NAME}.app"
            BlueprintName = "{PROJECT_NAME}"
            ReferencedContainer = "container:{PROJECT_NAME}.xcodeproj">
         </BuildableReference>
      </BuildableProductRunnable>
   </LaunchAction>
</Scheme>
"""
    (scheme_dir / f"{PROJECT_NAME}.xcscheme").write_text(scheme, encoding="utf-8")

    workspace = PROJECT_DIR / "project.xcworkspace/contents.xcworkspacedata"
    workspace.parent.mkdir(parents=True, exist_ok=True)
    workspace.write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<Workspace version="1.0">\n'
        f'   <FileRef location="self:"></FileRef>\n'
        '</Workspace>\n',
        encoding="utf-8",
    )

    meta = {
        "project": str(PBXPROJ.relative_to(ROOT)),
        "swift_files": len(APP_SOURCES),
        "test_files": len(TEST_SOURCES),
    }
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()
